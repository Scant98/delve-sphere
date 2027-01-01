// The web till's engine (SPEC §6, same behaviour as Android): works from what is saved on this device, queues every command,
// sends the queue in order when there is a connection, and follows the server's change stream. No React in here, so it can be tested alone.
import { keepCrew } from "../crew.ts";
import type { Business, Category, ChangeEvent, Mate, Order, OrderType, PaymentMethod, PrintAsk, PrintKind, Product, ShiftAsk, Snapshot, Staff, Table, ItemStatus } from "../types.ts";
import { applyOp, check, isClosed, MAX_QTY, Rejected, requestOf, type Op, type OpItem } from "./ops.ts";
/** A line to send: a catalogue product (productId) or a line typed at the till (productId null, with name and unitPrice). */
type CartItem = { productId: string | null; qty: number; note?: string; name?: string; unitPrice?: number };

interface Entry { op: Op; attempts: number; failed?: { code: string; message: string } }
interface Queue { owner?: { staffId: string; businessId: string; name: string }; entries: Entry[] }
interface Saved { me: Staff | null; signedOut: boolean; business: Business | null; staff: Staff[]; categories: Category[]; products: Product[]; tables: Table[]; orders: Order[]; /** What an Android device prints when it is asked for here. */ printer: PrintKind[]; /** Waiters whose closing the cashier has not answered. */ waiting: ShiftAsk[] }
const NOTHING: Saved = { me: null, signedOut: false, business: null, staff: [], categories: [], products: [], tables: [], orders: [], printer: [], waiting: [] };

export interface Failed { code: string; message: string; op: Op }
export type Conn = "connecting" | "live" | "offline";
export interface View extends Saved {
  phase: "loading" | "signin" | "ready" | "elsewhere";
  conn: Conn; paused: boolean; expired: boolean;
  /** Someone else's unsent work is on this device, and a different person has just signed in. */
  unsent: { name: string; count: number } | null;
  pending: number; failed: Failed[];
  /** Server clock minus this device's clock. */
  skew: number;
}
export const FIRST: View = { ...NOTHING, phase: "loading", conn: "connecting", paused: false, expired: false, unsent: null, pending: 0, failed: [], skew: 0 };

export interface Stream { close(): void }
export interface Deps {
  fetch: typeof fetch;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  newId: () => string;
  now: () => number;
  /** Asked right before every sale is saved: does this window still hold the till? */
  holds?: () => boolean;
  stream: (url: string, on: { open(): void; change(data: string): void; error(final: boolean): void }) => Stream;
}
/** Commands that change what a bill comes to, or settle it. */
const MONEY = new Set<Op["t"]>(["create", "add", "update", "discount", "pay", "void"]);
interface Answer { status: number; data: unknown; code: string; message: string }

const DATA = "delve_pos", QUEUE = "delve_pos_queue";
/** Refusals that mean "this has already happened". */
const DONE = new Set(["nothing_to_send", "invalid_transition", "order_closed"]);
const upsert = <T extends { id: string }>(l: T[], x: T) => (l.some((y) => y.id === x.id) ? l.map((y) => (y.id === x.id ? x : y)) : [...l, x]);
const byZone = (a: Table, b: Table) => (a.zone ?? "").localeCompare(b.zone ?? "") || a.name.localeCompare(b.name, undefined, { numeric: true });

export class PosEngine {
  private d: Deps;
  private s: Saved = NOTHING;
  private q: Queue = { entries: [] };
  private v: View = FIRST;
  private subs = new Set<() => void>();
  /** Raised on stop, sign-in and sign-out: work begun before that no longer counts. */
  private life = 0;
  private on = false;
  /** Raised each time this window takes or gives up the till. */
  private tenure = 0;
  private seq = 0;
  private stream: Stream | null = null;
  private heard = 0;
  private flushing = false;
  private guest: { staff: Staff; business: Business } | null = null;
  private wait = { load: 1000, send: 1000 };
  /** Print requests that the Android device has not confirmed yet. */
  private asked = new Map<string, () => void>();
  private timers: Partial<Record<"load" | "send" | "save", ReturnType<typeof setTimeout>>> = {};

  constructor(d: Deps) { this.d = d; }

  view = () => this.v;
  subscribe = (fn: () => void) => { this.subs.add(fn); return () => { this.subs.delete(fn); }; };

  private emit(p: Partial<View> = {}) {
    const waiting = new Map<string, Op[]>();
    for (const e of this.q.entries) if (!e.failed) waiting.set(e.op.orderId, [...(waiting.get(e.op.orderId) ?? []), e.op]);
    const rate = this.s.business?.vatRatePercent ?? 18, orders = this.s.orders.filter((o) => !waiting.has(o.id));
    for (const [id, ops] of waiting) {
      const o = ops.reduce<Order | null>((acc, op) => applyOp(acc, op, rate), this.s.orders.find((x) => x.id === id) ?? null);
      if (o) orders.push(o);
    }
    this.v = { ...this.v, ...this.s, orders, pending: this.q.entries.filter((e) => !e.failed).length, failed: this.q.entries.flatMap((e) => (e.failed ? [{ ...e.failed, op: e.op }] : [])), ...p };
    this.subs.forEach((f) => f());
  }

  // ---------- saved on this device ----------
  private read<T>(key: string, empty: T): T {
    try { return { ...empty, ...JSON.parse(this.d.storage.getItem(key) ?? "{}") }; } catch { return empty; }
  }
  /** The queue is money: it is written before anything else happens, and a command that cannot be saved is refused. */
  private saveQueue() { this.d.storage.setItem(QUEUE, JSON.stringify(this.q)); }
  private keepQueue() { try { this.saveQueue(); } catch { /* the copy in memory is still right */ } }
  private saveData = () => { clearTimeout(this.timers.save); delete this.timers.save; try { this.d.storage.setItem(DATA, JSON.stringify(this.s)); } catch { /* only a copy of the server's data */ } };
  private saveSoon() { this.timers.save ??= setTimeout(this.saveData, 400); }

  // ---------- life ----------
  /** Call once this window holds the till (see app.tsx: only one window at a time may send the queue). */
  start() {
    if (this.on) return;
    this.on = true; this.tenure++; this.life++;
    this.s = this.read(DATA, NOTHING); this.q = this.read(QUEUE, { entries: [] } as Queue);
    const known = this.s.me && this.s.business && !this.s.signedOut;
    this.emit({ phase: known ? "ready" : this.s.signedOut ? "signin" : "loading", conn: "connecting" });
    if (known) { void this.load(); void this.send(); } else if (!this.s.signedOut) void this.hello();
  }
  stop(phase: View["phase"] = "elsewhere") {
    if (!this.on) return this.emit({ phase });
    if (this.timers.save) this.saveData();
    this.on = false; this.tenure++; this.quiet(); this.emit({ phase, conn: "offline" });
  }
  private quiet() { this.life++; this.stream?.close(); this.stream = null; clearTimeout(this.timers.load); clearTimeout(this.timers.send); this.timers.load = this.timers.send = undefined; }
  /** The page is being put away. */
  hide() { if (this.timers.save) this.saveData(); }
  /** Back in view, or the network came back: phones drop the stream while asleep without saying so. */
  wake() {
    if (!this.on || this.v.phase !== "ready") return;
    this.wait = { load: 1000, send: 1000 };
    if (this.stream && !this.v.paused) this.listen(); else void this.load();
    void this.send();
  }
  /** A stream that has been silent for two minutes may be dead. */
  tick() { if (this.on && this.stream && this.d.now() - this.heard > 120_000) this.listen(); }

  private async call(method: string, path: string, body?: unknown, as = this.s.me?.id): Promise<Answer> {
    const cut = new AbortController(), timer = setTimeout(() => cut.abort(), 20_000);
    try {
      const r = await this.d.fetch(`/api/v1${path}`, {
        method, signal: cut.signal, credentials: "same-origin", cache: "no-store",
        headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(as ? { "x-delve-staff": as } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await r.text(), data = text ? JSON.parse(text) : null;   // a login page of some Wi-Fi is not our server: treated as offline
      return { status: r.status, data, code: data?.error ?? "error", message: data?.message ?? "" };
    } catch { return { status: 0, data: null, code: "network", message: "" }; }
    finally { clearTimeout(timer); }
  }

  // ---------- signing in and out ----------
  /** Nobody is known on this device. The browser may still be signed in, for example from the back office. */
  private async hello() {
    const life = this.life, r = await this.call("GET", "/me", undefined, undefined);
    if (life !== this.life) return;
    const d = r.data as { staff: Staff; business: Business } | null;
    if (r.status === 200 && d) this.meet(d.staff, d.business); else this.emit({ phase: "signin" });
  }
  async login(businessCode: string, username: string, pin: string): Promise<"ok" | "unsent" | "invalid" | "limited" | "paused" | "offline" | "server"> {
    const held = this.tenure, r = await this.call("POST", "/auth/login", { businessCode, username, pin }, "");
    if (held !== this.tenure) return "offline";   // another window took the till meanwhile
    if (r.status !== 200) return r.status === 0 ? "offline" : r.status === 429 ? "limited" : r.code === "suspended" ? "paused" : r.status < 500 ? "invalid" : "server";
    const d = r.data as { staff: Staff; business: Business; team?: Mate[] };
    if (!this.meet(d.staff, d.business)) return "unsent";
    keepCrew(d.business, d.team, this.d.storage);
    return "ok";
  }
  private meet(staff: Staff, business: Business): boolean {
    const o = this.q.owner;
    if (this.q.entries.length && o && (o.staffId !== staff.id || o.businessId !== business.id)) {
      this.guest = { staff, business };
      this.emit({ phase: "signin", unsent: { name: o.name, count: this.q.entries.length } });
      return false;
    }
    this.quiet(); this.guest = null;
    this.s = { ...(this.s.me?.id === staff.id && this.s.business?.id === business.id ? this.s : NOTHING), me: staff, business, signedOut: false };
    this.saveData(); this.wait = { load: 1000, send: 1000 };
    this.emit({ phase: "ready", conn: "connecting", expired: false, paused: false, unsent: null });
    void this.load(); void this.send();
    return true;
  }
  /** The person who just signed in chose: erase the other person's unsent work, or go back. */
  async settle(erase: boolean) {
    const g = this.guest;
    if (!g || !this.on) return;
    this.guest = null;
    if (erase) { this.q = { entries: [] }; this.keepQueue(); this.meet(g.staff, g.business); }
    else { await this.call("POST", "/auth/logout", {}, ""); this.emit({ unsent: null }); }
  }
  /** False when the server cannot be reached: the browser would stay signed in, so we do not pretend. Unsent work stays here. */
  async logout(): Promise<boolean> {
    const held = this.tenure, r = await this.call("POST", "/auth/logout", {}, "");
    if (held !== this.tenure || r.status === 0 || r.status >= 500) return false;
    this.quiet(); this.s = { ...NOTHING, signedOut: true }; this.saveData();
    this.emit({ phase: "signin", expired: false, paused: false });
    return true;
  }
  private expired() { this.quiet(); this.s = { ...this.s, signedOut: true }; this.saveData(); this.emit({ phase: "signin", expired: true, conn: "offline" }); }

  // ---------- from the server ----------
  private later(what: "load" | "send", ms?: number) {
    clearTimeout(this.timers[what]);
    this.timers[what] = setTimeout(() => void this[what](), ms ?? this.wait[what]);
    this.wait[what] = Math.min(30_000, this.wait[what] * 2);
  }
  private async load() {
    const life = ++this.life;
    clearTimeout(this.timers.load); this.stream?.close(); this.stream = null;
    if (this.v.conn === "live") this.emit({ conn: "connecting" });
    const [who, snap] = await Promise.all([this.call("GET", "/me"), this.call("GET", "/snapshot")]);
    if (life !== this.life) return;
    if (who.status === 401 || snap.status === 401) return this.expired();
    if (who.code === "suspended" || snap.code === "suspended") { this.emit({ paused: true, conn: "offline" }); return this.later("load", 5000); }
    if (who.status !== 200 || snap.status !== 200) { this.emit({ conn: "offline" }); return this.later("load"); }
    const x = snap.data as Snapshot;
    this.seq = x.seq; this.wait.load = 1000;
    this.s = { me: (who.data as { staff: Staff }).staff, signedOut: false, business: x.business, staff: x.staff, categories: x.categories, products: x.products, tables: [...x.tables].sort(byZone), orders: x.orders, printer: x.printer ?? [], waiting: x.waiting ?? [] };
    keepCrew(x.business, x.team, this.d.storage);
    this.saveSoon(); this.emit({ paused: false, skew: x.serverTime - this.d.now() });
    this.listen(); void this.send();
  }
  private listen() {
    this.stream?.close(); this.heard = this.d.now();
    const mine: Stream = this.d.stream(`/api/v1/events?since=${this.seq}&as=${this.s.me!.id}`, {
      open: () => { if (this.stream === mine) { this.heard = this.d.now(); this.emit({ conn: "live" }); void this.send(); } },
      change: (data) => { if (this.stream !== mine) return; this.heard = this.d.now(); try { this.change(JSON.parse(data) as ChangeEvent); } catch { /* not ours */ } },
      error: (final) => { if (this.stream !== mine) return; this.emit({ conn: "offline" }); if (final) { this.stream = null; this.later("load", 2000); } },
    });
    this.stream = mine;
  }
  private change(e: ChangeEvent) {
    if (e.seq <= this.seq) return;
    this.seq = e.seq;
    const s = this.s, gone = e.type.endsWith(".deleted") || !e.data;
    const list = <T extends { id: string }>(l: T[]) => (gone ? l.filter((x) => x.id !== e.id) : upsert(l, e.data as T));
    if (e.entity === "order") { if (gone) this.s = { ...s, orders: list(s.orders) }; else this.put(e.data as Order); }
    else if (e.entity === "product") this.s = { ...s, products: list(s.products) };
    else if (e.entity === "category") this.s = { ...s, categories: list(s.categories).sort((a, b) => a.sort - b.sort) };
    else if (e.entity === "table") this.s = { ...s, tables: list(s.tables).sort(byZone) };
    else if (e.entity === "staff") this.s = { ...s, staff: list(s.staff) };
    else if (e.entity === "printer") this.s = { ...s, printer: gone ? [] : (e.data as { kinds: PrintKind[] }).kinds };
    else if (e.entity === "shift") this.s = { ...s, waiting: list(s.waiting) };
    else if (e.entity === "print") { if (e.action === "queued") this.asked.get(e.id)?.(); return; }
    else if (e.entity === "business" && !gone) this.s = { ...s, business: { ...s.business!, ...(e.data as Business) } };
    this.saveSoon(); this.emit();
  }
  /** Keeps the newest version, whether it came as an answer or on the stream. */
  private put(o: Order) {
    const old = this.s.orders.find((x) => x.id === o.id);
    if (!old || old.updatedAt <= o.updatedAt) this.s = { ...this.s, orders: upsert(this.s.orders, o) };
  }

  // ---------- to the server ----------
  private async send() {
    clearTimeout(this.timers.send);
    if (this.flushing || !this.on) return;
    this.flushing = true;
    try {
      while (this.on && this.v.phase === "ready" && !this.v.paused) {
        const e = this.q.entries.find((x) => !x.failed);
        if (!e) { this.wait.send = 1000; return; }
        const again = e.attempts > 0, who = this.s.me!.id, r = requestOf(e.op);
        e.attempts++; this.keepQueue();
        const a = await this.call(r.method, r.path, r.body);
        // Another window took over, or someone else signed in: the queue in memory is no longer the one that counts.
        if (!this.on || this.s.me?.id !== who || !this.q.entries.includes(e)) return;
        const drop = () => { this.q = { ...this.q, entries: this.q.entries.filter((x) => x !== e) }; };
        if (a.status >= 200 && a.status < 300) { const o = a.data as Order | null; if (o?.id === e.op.orderId) this.put(o); drop(); }
        else if (a.status === 401) return this.expired();
        else if (a.code === "suspended") { this.emit({ paused: true }); return this.later("load", 5000); }
        else if (a.status === 0 || a.status >= 500 || a.status === 408 || a.status === 429) { if (!a.status) this.emit({ conn: "offline" }); return this.later("send"); }
        else if (a.status === 409 && r.settled && again && DONE.has(a.code)) drop();
        else {
          e.failed = { code: a.code, message: a.message };
          // The bill is not what this device showed, so nothing more may happen to that order until someone has looked. Other orders go on.
          if (MONEY.has(e.op.t))
            for (const x of this.q.entries) if (!x.failed && x.op.orderId === e.op.orderId) x.failed = { code: "earlier", message: "" };
        }
        this.wait.send = 1000; this.keepQueue(); this.saveSoon(); this.emit();
      }
    } finally { this.flushing = false; }
  }
  /** Sends one order's refused commands once more, for example after a manager switched the product on again. */
  retry(orderId: string) { for (const e of this.q.entries) if (e.op.orderId === orderId) delete e.failed; this.keepQueue(); this.emit(); void this.send(); }
  /** Forgets one order's refused commands. The screen already shows the server's version. */
  discard(orderId: string) { this.q = { ...this.q, entries: this.q.entries.filter((e) => !e.failed || e.op.orderId !== orderId) }; this.keepQueue(); this.emit(); }

  // ---------- commands ----------
  /** Checks and records the steps together: all of them, or none. */
  private run(...ops: Op[]) {
    const { me, business, orders } = this.v;
    if (!this.on || !me || !business || this.v.phase !== "ready") throw new Rejected("unauthorized");
    if (this.v.paused) throw new Rejected("suspended");
    if (this.d.holds?.() === false) { this.stop("elsewhere"); throw new Rejected("unauthorized"); }
    let order = orders.find((o) => o.id === ops[0].orderId) ?? null;
    for (const op of ops) {
      if (op.t !== "status" && this.q.entries.some((e) => e.failed && MONEY.has(e.op.t) && e.op.orderId === op.orderId)) throw new Rejected("unresolved");
      check(op, order, me.role, business);
      if (ops.length > 1) order = applyOp(order, op, business.vatRatePercent);
    }
    const before = this.q;
    this.q = { owner: { staffId: me.id, businessId: business.id, name: me.name }, entries: [...before.entries, ...ops.map((op) => ({ op, attempts: 0 }))] };
    try { this.saveQueue(); } catch { this.q = before; throw new Rejected("storage"); }
    this.emit(); void this.send();
  }
  private items(l: CartItem[]): OpItem[] {
    return l.map((x) => {
      if (x.productId === null) {
        // A line typed at the till: the name and price the waiter wrote (the server checks them too).
        const name = x.name?.trim() ?? "";
        if (!name || name.length > 60 || !Number.isInteger(x.unitPrice) || (x.unitPrice ?? 0) < 1 || (x.unitPrice ?? 0) > 1_000_000_000) throw new Rejected("invalid");
        return { id: this.d.newId(), productId: null, name, unitPrice: x.unitPrice!, qty: x.qty, note: x.note || undefined };
      }
      const p = this.s.products.find((y) => y.id === x.productId);
      if (!p) throw new Rejected("not_found");
      if (!p.available) throw new Rejected("product_unavailable");
      return { id: this.d.newId(), productId: p.id, name: p.name, unitPrice: p.price, qty: x.qty, note: x.note || undefined };
    });
  }
  private time = () => this.d.now() + this.v.skew;
  private skip = () => this.s.products.filter((p) => !p.needsPrep).map((p) => p.id);
  order = (id: string) => this.v.orders.find((o) => o.id === id);

  create(o: { type: OrderType; tableId?: string; customerName?: string; items: CartItem[] }): string {
    if (!o.items.length) throw new Rejected("empty_order");
    const orderId = this.d.newId();
    this.run({ t: "create", orderId, type: o.type, tableId: o.tableId, customerName: o.customerName?.trim() || undefined, staffId: this.s.me?.id ?? "", at: this.time(), items: this.items(o.items) });
    return orderId;
  }
  /** A line typed at the till, added to an open order as a draft (the waiter sends it with the rest). */
  addCustom(orderId: string, name: string, unitPrice: number) { this.run({ t: "add", orderId, items: this.items([{ productId: null, qty: 1, name, unitPrice }]) }); }
  /** The cashier's typed line on an open bill: sent to the kitchen in the same step, like addAndSend. */
  addCustomAndSend(orderId: string, name: string, unitPrice: number) { this.run({ t: "add", orderId, items: this.items([{ productId: null, qty: 1, name, unitPrice }]), send: { at: this.time(), skip: this.skip() } }); }
  /** One more of a product: raises the unsent line without a note, or adds a line. */
  add(orderId: string, productId: string) {
    const same = this.order(orderId)?.items.find((i) => i.productId === productId && i.status === "draft" && !i.voided && !i.note);
    if (same) this.update(orderId, same.id, { qty: Math.min(MAX_QTY, same.qty + 1) }); else this.run({ t: "add", orderId, items: this.items([{ productId, qty: 1 }]) });
  }
  /** The cashier's add at the end (a drink, say): one tap is one new line, sent to the kitchen in the same step. Never merges with an earlier line, so a repeated tap cannot change it. */
  addAndSend(orderId: string, productId: string) { this.run({ t: "add", orderId, items: this.items([{ productId, qty: 1 }]), send: { at: this.time(), skip: this.skip() } }); }
  update(orderId: string, itemId: string, p: { qty?: number; note?: string; voided?: boolean }) { this.run({ t: "update", orderId, itemId, ...p }); }
  sendToKitchen(orderId: string) { this.run({ t: "send", orderId, at: this.time(), skip: this.skip() }); }
  bill(orderId: string) { this.run({ t: "bill", orderId }); }
  pay(orderId: string, method: PaymentMethod, amount: number, reference?: string) { this.paySplit(orderId, [{ method, amount, reference }]); }
  /** One bill paid in several ways, in this order (cash last). */
  paySplit(orderId: string, parts: { method: PaymentMethod; amount: number; reference?: string }[]) {
    if (!parts.length) throw new Rejected("invalid");
    this.run(...parts.map(({ method, amount, reference }): Op => ({ t: "pay", orderId, paymentId: this.d.newId(), method, amount, reference: reference?.trim() || undefined, staffId: this.s.me?.id ?? "", at: this.time(), skip: this.skip() })));
  }
  discount(orderId: string, amount: number, reason?: string) { this.run({ t: "discount", orderId, amount, reason: (amount > 0 && reason?.trim().slice(0, 100)) || undefined }); }
  void(orderId: string, reason: string) { this.run({ t: "void", orderId, reason: reason.trim() || undefined, at: this.time() }); }
  status(orderId: string, itemId: string, status: ItemStatus) { this.run({ t: "status", orderId, itemId, status }); }
  /**
   * Asks the Android device beside the printers to print. "sent": it is in its queue. "silent": it does not answer (it still prints if it comes
   * back within ten minutes). The server must know the order as this screen shows it, so unsent work goes first.
   */
  async print(orderId: string, kind: PrintKind, wait = 12_000): Promise<"sent" | "silent" | "offline" | "failed"> {
    const life = this.life, until = this.d.now() + 8000;
    while (this.q.entries.some((e) => !e.failed && e.op.orderId === orderId)) {
      if (this.d.now() > until || this.v.conn === "offline") return "offline";
      await new Promise((r) => setTimeout(r, 100));
    }
    const id = this.d.newId(), ask = () => this.call("POST", `/orders/${orderId}/print`, { id, kind });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const heard = new Promise<boolean>((done) => { this.asked.set(id, () => done(true)); timer = setTimeout(() => done(false), wait); });
    try {
      const a = await ask();
      if (life !== this.life) return "failed";
      if (a.status === 401) { this.expired(); return "failed"; }
      if (a.status === 0 || a.status >= 500) return "offline";
      if (a.status >= 300) return "failed";
      if (await heard) return "sent";
      const b = await ask();   // the stream may have missed it
      return b.status < 300 && (b.data as PrintAsk | null)?.queued ? "sent" : "silent";
    } finally { clearTimeout(timer); this.asked.delete(id); }
  }
  /** Online only (SPEC §12). */
  attendance = (action?: "in" | "out") => (action ? this.call("POST", "/attendance/clock", { id: this.d.newId(), action }) : this.call("GET", "/attendance/me"));
  /** Online only (SPEC §15): the day report, and closing a shift. The figures are the server's, so that every device counts the same. */
  ask = async <T>(path: string, body?: unknown): Promise<{ data: T } | { bad: string }> => {
    const life = this.life, a = await this.call(body === undefined ? "GET" : "POST", path, body);
    if (a.status === 401 && life === this.life) this.expired();
    return a.status >= 200 && a.status < 300 ? { data: a.data as T } : { bad: a.status === 0 ? "offline" : a.code };
  };
}

export const openOrders = (l: Order[]) => l.filter((o) => !isClosed(o));
