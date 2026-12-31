// The web till's engine (SPEC §6, same behaviour as Android): works from what is saved on this device, queues every command,
// sends the queue in order when there is a connection, and follows the server's change stream. No React in here, so it can be tested alone.
import type { Business, Category, MoneyView, ChangeEvent, Delivery, Order, OrderType, PaymentMethod, Place, Product, RelayPass, RiderPlace, Role, Snapshot, Staff, Table, ItemStatus } from "../types.ts";
import { LocalLink, type LocalState, type Mark } from "./local.ts";
import { applyOp, canPay, check, isClosed, MAX_QTY, Rejected, requestOf, type DeliveryStep, type Op, type OpItem } from "./ops.ts";

/** `out` = passed to the local relay, `n` = its place in the relay's list, `ack` = a kitchen screen has it. */
interface Entry { id: string; op: Op; attempts: number; made: number; out?: boolean; n?: number; ack?: boolean; failed?: { code: string; message: string } }
interface Queue { owner?: { staffId: string; businessId: string; name: string }; entries: Entry[] }
interface Saved { me: Staff | null; signedOut: boolean; business: Business | null; staff: Staff[]; categories: Category[]; products: Product[]; tables: Table[]; orders: Order[]; relay?: RelayPass }
const NOTHING: Saved = { me: null, signedOut: false, business: null, staff: [], categories: [], products: [], tables: [], orders: [] };

export interface Failed { code: string; message: string; op: Op }
export type Conn = "connecting" | "live" | "offline";
/** Where an order made during a bad connection has got to. `food` = it has something for the kitchen; `sent` = through DELVE, `got` = a kitchen screen has it. */
export interface Trail { food: boolean; kitchen: "no" | "sent" | "got"; cloud: boolean }
export interface View extends Saved {
  phase: "loading" | "signin" | "ready" | "elsewhere";
  conn: Conn; paused: boolean; expired: boolean;
  /** Someone else's unsent work is on this device, and a different person has just signed in. */
  unsent: { name: string; count: number } | null;
  pending: number; failed: Failed[];
  local: LocalState; trails: Record<string, Trail>;
  /** Orders with work that is still only on someone else's device: whose. */
  waits: Record<string, string>;
  /** Raised when a provider reported money, or it was put on a bill. */
  money: number;
  /** Raised when a conversation changed. */
  chat: number;
  /** Server clock minus this device's clock. */
  skew: number;
}
export const FIRST: View = { ...NOTHING, phase: "loading", conn: "connecting", paused: false, expired: false, unsent: null, pending: 0, failed: [], local: "off", trails: {}, waits: {}, money: 0, chat: 0, skew: 0 };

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
/** Work that later work on the order can build on. Steps in the kitchen and a promised time hold nothing up. */
const basis = (op: Op) => op.t !== "status" && op.t !== "promise";
const MONEY = new Set<Op["t"]>(["create", "add", "update", "discount", "pay", "ask", "void"]);
interface Answer { status: number; data: unknown; code: string; message: string }

/** A command the server has not answered after this long is also passed to the local relay. */
const SLOW = 2000;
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
  private timers: Partial<Record<"load" | "send" | "save", ReturnType<typeof setTimeout>>> = {};

  private link: LocalLink;
  private trails = new Map<string, Trail & { at: number }>();
  /** The server's clock up to which this device has heard everything. */
  private known = 0;
  private passAt = 0;

  constructor(d: Deps) {
    this.d = d;
    this.link = new LocalLink({
      fetch: d.fetch, storage: d.storage, newId: d.newId,
      // Passed on when the server cannot be reached, or is slow to answer.
      out: () => { const l = this.v.phase === "ready" ? this.q.entries.filter((e) => !e.failed && e.n === undefined && (this.v.conn !== "live" || this.d.now() - e.made > SLOW)) : []; if (l.some((e) => !e.out)) { l.forEach((e) => { e.out = true; }); this.keepQueue(); } return l; },
      own: (x) => {
        const e = this.q.entries.find((y) => y.id === x.id);
        if (!e) return false;
        if (x.k === "op") e.n = x.n; else if (x.k === "ack") e.ack = true;
        else if (x.k === "done") this.q = { ...this.q, entries: this.q.entries.filter((y) => y !== e) };   // another device sent it for us
        return true;
      },
      fresh: () => { for (const e of this.q.entries) delete e.n; },
      changed: () => { this.keepQueue(); this.settled(); this.emit(); void this.send(); },
    });
  }

  view = () => this.v;
  subscribe = (fn: () => void) => { this.subs.add(fn); return () => { this.subs.delete(fn); }; };

  private emit(p: Partial<View> = {}) {
    this.v = { ...this.v, ...p };
    // Other devices' commands and our own, in the relay's order; what the relay does not have yet comes last.
    const waiting = new Map<string, { op: Op; n: number; peer?: { role: Role; name: string } }[]>(), waits: Record<string, string> = {};
    const put = (x: { op: Op; n: number; peer?: { role: Role; name: string } }) => { const l = waiting.get(x.op.orderId); if (l) l.push(x); else waiting.set(x.op.orderId, [x]); };
    for (const x of this.link.peers()) { put({ op: x.op, n: x.n, peer: x }); if (!x.done && basis(x.op)) waits[x.op.orderId] ??= x.name; }
    for (const e of this.q.entries) if (!e.failed) put({ op: e.op, n: e.n ?? Infinity });
    const rate = this.s.business?.vatRatePercent ?? 18, orders = this.s.orders.filter((o) => !waiting.has(o.id));
    for (const [id, ops] of waiting) {
      const o = ops.sort((a, b) => (a.n === b.n ? 0 : a.n - b.n)).reduce<Order | null>((acc, { op, peer }) => {
        if (!peer) return applyOp(acc, op, rate);
        // The same rules as for this device's own commands. One that no longer fits is left out; the server decides in the end.
        try { check(op, acc, peer.role, this.s.business!); const next = applyOp(acc, op, rate); return next && !next.staffName && op.t === "create" ? { ...next, staffName: peer.name } : next; } catch { return acc; }
      }, this.s.orders.find((x) => x.id === id) ?? null);
      if (o) orders.push(o);
    }
    this.follow(orders);
    this.v = { ...this.v, ...this.s, orders, local: this.link.state, waits, trails: Object.fromEntries(this.trails), pending: this.q.entries.filter((e) => !e.failed).length, failed: this.q.entries.flatMap((e) => (e.failed ? [{ ...e.failed, op: e.op }] : [])) };
    this.subs.forEach((f) => f());
  }

  /** Remembers where orders made without a good connection have got to. */
  private follow(orders: Order[]) {
    const now = this.d.now(), mine = this.q.entries.filter((e) => !e.failed && e.op.t !== "status"), bad = this.v.conn === "offline";
    for (const id of new Set([...this.trails.keys(), ...(bad ? mine.map((e) => e.op.orderId) : [])])) {
      const l = mine.filter((e) => e.op.orderId === id), was = this.trails.get(id), o = orders.find((x) => x.id === id);
      if (!o || (!l.length && was && now - was.at > 10 * 60_000)) { this.trails.delete(id); continue; }
      const sends = l.filter((e) => "skip" in e.op), skip = sends.flatMap((e) => ("skip" in e.op ? e.op.skip : []));
      const food = was?.food || (sends.length > 0 && o.items.some((i) => !i.voided && !skip.includes(i.productId)));
      this.trails.set(id, { food, cloud: !l.length, at: l.length ? now : was?.at ?? now, kitchen: sends.length ? (sends.every((e) => e.ack) ? "got" : "no") : was?.kitchen === "got" ? "got" : l.length ? was?.kitchen ?? "no" : "sent" });
    }
  }
  /** Lets go of other devices' work once the server's version has it. True when something was let go. */
  private settled() {
    const mine = new Map<string, number>();
    for (const e of this.q.entries) if (!e.failed) mine.set(e.op.orderId, Math.min(mine.get(e.op.orderId) ?? Infinity, e.n ?? Infinity));
    return this.link.clean(this.s.orders, mine, this.known, this.s.business?.vatRatePercent ?? 18, this.d.now() + this.v.skew);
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
    for (const e of this.q.entries) { e.id ??= this.d.newId(); e.made ??= 0; }   // saved by an earlier version
    const known = this.s.me && this.s.business && !this.s.signedOut;
    this.emit({ phase: known ? "ready" : this.s.signedOut ? "signin" : "loading", conn: "connecting" });
    if (known) { this.link.use(this.s.relay); void this.load(); void this.send(); } else if (!this.s.signedOut) void this.hello();
  }
  stop(phase: View["phase"] = "elsewhere") {
    if (!this.on) return this.emit({ phase });
    if (this.timers.save) this.saveData();
    this.on = false; this.tenure++; this.quiet(); this.link.stop(); this.emit({ phase, conn: "offline" });
  }
  private quiet() { this.life++; this.stream?.close(); this.stream = null; clearTimeout(this.timers.load); clearTimeout(this.timers.send); this.timers.load = this.timers.send = undefined; }
  /** The page is being put away. */
  hide() { if (this.timers.save) this.saveData(); }
  /** Back in view, or the network came back: phones drop the stream while asleep without saying so. */
  wake() {
    if (!this.on || this.v.phase !== "ready") return;
    this.wait = { load: 1000, send: 1000 };
    if (this.stream && !this.v.paused) this.listen(); else void this.load();
    this.link.kick(); void this.send();
  }
  /** A stream that has been silent for two minutes may be dead. */
  tick() { if (this.on && this.stream && this.d.now() - this.heard > 120_000) this.listen(); if (this.on && this.stream && this.s.relay && this.d.now() - this.passAt > 12 * 3600_000) void this.load(); }   // a fresh pass for the relay, well before the old one ends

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
    const d = r.data as { staff: Staff; business: Business };
    return this.meet(d.staff, d.business) ? "ok" : "unsent";
  }
  private meet(staff: Staff, business: Business): boolean {
    const o = this.q.owner;
    if (this.q.entries.length && o && (o.staffId !== staff.id || o.businessId !== business.id)) {
      this.guest = { staff, business };
      this.emit({ phase: "signin", unsent: { name: o.name, count: this.q.entries.length } });
      return false;
    }
    this.quiet(); this.guest = null;
    if (this.s.me?.id !== staff.id) this.link.forget();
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
    if (erase) { if (this.q.owner?.businessId === g.business.id) this.link.tell(this.q.entries.flatMap((e): Mark[] => (e.out ? [{ k: "gone", id: e.id }] : []))); this.q = { entries: [] }; this.keepQueue(); this.meet(g.staff, g.business); }
    else { await this.call("POST", "/auth/logout", {}, ""); this.emit({ unsent: null }); }
  }
  /** False when the server cannot be reached: the browser would stay signed in, so we do not pretend. Unsent work stays here. */
  async logout(): Promise<boolean> {
    const held = this.tenure, r = await this.call("POST", "/auth/logout", {}, "");
    if (held !== this.tenure || r.status === 0 || r.status >= 500) return false;
    this.quiet(); this.link.stop(); this.s = { ...NOTHING, signedOut: true }; this.saveData();
    this.emit({ phase: "signin", expired: false, paused: false });
    return true;
  }
  private expired() { this.quiet(); this.link.stop(); this.s = { ...this.s, signedOut: true }; this.saveData(); this.emit({ phase: "signin", expired: true, conn: "offline" }); }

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
    this.seq = x.seq; this.known = x.serverTime; this.passAt = this.d.now(); this.wait.load = 1000;
    this.s = { me: (who.data as { staff: Staff }).staff, signedOut: false, business: x.business, staff: x.staff, categories: x.categories, products: x.products, tables: [...x.tables].sort(byZone), orders: x.orders, relay: x.relay };
    if (x.relay) this.link.use(x.relay); else this.link.forget();
    this.settled(); this.saveSoon(); this.emit({ paused: false, skew: x.serverTime - this.d.now() });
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
    this.seq = e.seq; this.known = Math.max(this.known, e.at);
    if (e.entity === "money") return this.emit({ money: e.seq });
    if (e.entity === "chat" || e.entity === "issue") return this.emit({ chat: e.seq });
    const s = this.s, gone = e.type.endsWith(".deleted") || !e.data;
    const list = <T extends { id: string }>(l: T[]) => (gone ? l.filter((x) => x.id !== e.id) : upsert(l, e.data as T));
    if (e.entity === "order") { if (gone) this.s = { ...s, orders: list(s.orders) }; else this.put(e.data as Order); }
    else if (e.entity === "product") this.s = { ...s, products: list(s.products) };
    else if (e.entity === "category") this.s = { ...s, categories: list(s.categories).sort((a, b) => a.sort - b.sort) };
    else if (e.entity === "table") this.s = { ...s, tables: list(s.tables).sort(byZone) };
    else if (e.entity === "staff") this.s = { ...s, staff: list(s.staff) };
    else if (e.entity === "business" && !gone) this.s = { ...s, business: e.data as Business };   // whole, so a setting that was taken away goes here too
    this.saveSoon(); const less = this.settled(); this.emit(); if (less) void this.send();
    if (e.entity === "business" && this.s.business?.relay?.v !== this.s.relay?.v && this.s.me?.role !== "accountant") void this.load();   // the owner changed the relay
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
        const e = this.q.entries.find((x) => !x.failed && !this.held(x));
        if (!e) { this.wait.send = 1000; return; }
        const again = e.attempts > 0 || e.n !== undefined, who = this.s.me!.id, r = requestOf(e.op);
        e.attempts++; this.keepQueue();
        const a = await this.call(r.method, r.path, r.body);
        // Another window took over, or someone else signed in: the queue in memory is no longer the one that counts.
        if (!this.on || this.s.me?.id !== who) return;
        if (!this.q.entries.includes(e)) continue;   // erased, or another device sent it meanwhile
        const drop = () => { this.q = { ...this.q, entries: this.q.entries.filter((x) => x !== e) }; };
        if (a.status >= 200 && a.status < 300) { const o = a.data as Order | null; if (o?.id === e.op.orderId) this.put(o); drop(); if (e.out) this.link.tell([{ k: "done", id: e.id, when: o?.updatedAt }]); }
        else if (a.status === 401) return this.expired();
        else if (a.code === "suspended") { this.emit({ paused: true }); return this.later("load", 5000); }
        else if (a.status === 0 || a.status >= 500 || a.status === 408 || a.status === 429) { if (!a.status) { this.emit({ conn: "offline" }); this.link.kick(); } return this.later("send"); }
        else if (a.status === 409 && r.settled && again && DONE.has(a.code)) { drop(); if (e.out) this.link.tell([{ k: "done", id: e.id, when: this.d.now() + this.v.skew }]); }
        else {
          e.failed = { code: a.code, message: a.message };
          // The bill is not what this device showed, so nothing more may happen to that order until someone has looked. Other orders go on.
          if (MONEY.has(e.op.t))
            for (const x of this.q.entries) if (!x.failed && x.op.orderId === e.op.orderId) x.failed = { code: "earlier", message: "" };
          const off = this.q.entries.filter((x) => x.failed && x.out);
          this.link.tell(off.map((x) => ({ k: "gone", id: x.id })));
          for (const x of off) { x.id = this.d.newId(); delete x.out; delete x.n; delete x.ack; }   // tried again, it is passed on as new
        }
        this.wait.send = 1000; this.keepQueue(); this.settled(); this.saveSoon(); this.emit();
      }
    } finally { this.flushing = false; }
  }
  /** Work that builds on another device's: the server must have that first. A step in the kitchen holds nothing up. */
  private held(e: Entry) { return this.link.peers().some((p) => !p.done && basis(p.op) && p.op.orderId === e.op.orderId && p.n < (e.n ?? Infinity)); }
  /** Sends another device's part of an order from here, when that phone is broken or has gone home. The ids stay, so it cannot be recorded twice. */
  take(orderId: string) {
    const me = this.v.me;
    if (!me || !canPay(me.role) || this.v.conn !== "live") throw new Rejected("forbidden");
    const l = this.link.peers().filter((p) => !p.done && basis(p.op) && p.op.orderId === orderId), before = this.q;
    if (!l.length) return;
    this.q = { owner: { staffId: me.id, businessId: this.v.business!.id, name: me.name }, entries: [...l.map((p): Entry => ({ id: p.id, op: p.op, attempts: 0, made: this.d.now(), out: true, n: p.n })), ...before.entries] };
    try { this.saveQueue(); } catch { this.q = before; throw new Rejected("storage"); }
    this.link.take(l.map((p) => p.id)); this.emit(); void this.send();
  }
  /** A kitchen screen is open on this device. */
  kitchen(on: boolean) { this.link.kitchen(on); }
  /** Sends one order's refused commands once more, for example after a manager switched the product on again. */
  retry(orderId: string) { for (const e of this.q.entries) if (e.op.orderId === orderId) delete e.failed; this.keepQueue(); this.emit(); void this.send(); }
  /** Forgets one order's refused commands. The screen already shows the server's version. */
  discard(orderId: string) { this.q = { ...this.q, entries: this.q.entries.filter((e) => !e.failed || e.op.orderId !== orderId) }; this.keepQueue(); this.emit(); }

  // ---------- commands ----------
  private run(op: Op) {
    const { me, business, orders } = this.v;
    if (!this.on || !me || !business || this.v.phase !== "ready") throw new Rejected("unauthorized");
    if (this.v.paused) throw new Rejected("suspended");
    if (this.d.holds?.() === false) { this.stop("elsewhere"); throw new Rejected("unauthorized"); }
    if (op.t !== "status" && this.q.entries.some((e) => e.failed && MONEY.has(e.op.t) && e.op.orderId === op.orderId)) throw new Rejected("unresolved");
    check(op, orders.find((o) => o.id === op.orderId) ?? null, me.role, business);
    const before = this.q;
    this.q = { owner: { staffId: me.id, businessId: business.id, name: me.name }, entries: [...before.entries, { id: this.d.newId(), op, attempts: 0, made: this.d.now() }] };
    try { this.saveQueue(); } catch { this.q = before; throw new Rejected("storage"); }
    this.emit(); void this.send();
    if (this.link.state !== "off") { if (this.v.conn !== "live") this.link.kick(); else setTimeout(() => { if (this.on && this.q.entries.length) this.link.kick(); }, SLOW + 50); }
  }
  private items(l: { productId: string; qty: number; note?: string }[]): OpItem[] {
    return l.map((x) => {
      const p = this.s.products.find((y) => y.id === x.productId);
      if (!p) throw new Rejected("not_found");
      if (!p.available) throw new Rejected("product_unavailable");
      return { id: this.d.newId(), productId: p.id, name: p.name, unitPrice: p.price, qty: x.qty, note: x.note || undefined };
    });
  }
  private time = () => this.d.now() + this.v.skew;
  private skip = () => [this.s.business!.id, ...this.s.products.filter((p) => !p.needsPrep).map((p) => p.id)];   // the first is the delivery fee
  order = (id: string) => this.v.orders.find((o) => o.id === id);

  create(o: { type: OrderType; tableId?: string; customerName?: string; note?: string; items: { productId: string; qty: number; note?: string }[]; delivery?: Pick<Delivery, "phone" | "area" | "address"> & { minutes?: number; place?: Place } }): string {
    if (!o.items.length) throw new Rejected("empty_order");
    const orderId = this.d.newId(), to = o.delivery, fee = this.s.business?.delivery?.areas.find((a) => a.name === to?.area)?.fee;
    if (to && fee === undefined) throw new Rejected("price_changed");
    this.run({ t: "create", orderId, type: o.type, tableId: o.tableId, customerName: o.customerName?.trim() || undefined, note: o.note?.trim() || undefined, staffId: this.s.me?.id ?? "", at: this.time(), items: this.items(o.items),
      delivery: to && { phone: to.phone.trim(), area: to.area, address: to.address?.trim() || undefined, dueAt: to.minutes ? this.time() + to.minutes * 60_000 : undefined, ...to.place, fee: fee!, feeId: this.d.newId(), feeProduct: this.s.business!.id } });
    return orderId;
  }
  /** One more of a product: raises the unsent line without a note, or adds a line. */
  add(orderId: string, productId: string) {
    const same = this.order(orderId)?.items.find((i) => i.productId === productId && i.status === "draft" && !i.voided && !i.note);
    if (same) this.update(orderId, same.id, { qty: Math.min(MAX_QTY, same.qty + 1) }); else this.run({ t: "add", orderId, items: this.items([{ productId, qty: 1 }]) });
  }
  update(orderId: string, itemId: string, p: { qty?: number; note?: string; voided?: boolean }) { this.run({ t: "update", orderId, itemId, ...p }); }
  sendToKitchen(orderId: string) { this.run({ t: "send", orderId, at: this.time(), skip: this.skip() }); }
  bill(orderId: string) { this.run({ t: "bill", orderId }); }
  /** `requestId`: this confirms mobile money that was asked for. */
  pay(orderId: string, method: PaymentMethod, amount: number, reference?: string, requestId?: string) {
    this.run({ t: "pay", orderId, paymentId: requestId ?? this.d.newId(), method, amount, reference: reference?.trim() || undefined, staffId: this.s.me?.id ?? "", at: this.time(), skip: this.skip() });
  }
  ask(orderId: string, method: PaymentMethod, amount: number) { const requestId = this.d.newId(); this.run({ t: "ask", orderId, requestId, method, amount, staffId: this.s.me?.id ?? "", at: this.time() }); return requestId; }
  unask(orderId: string, requestId: string) { this.run({ t: "unask", orderId, requestId }); }
  /** Online only: guests' and staff's messages, and private links for guests. Status 0 = no connection. */
  async talk<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<{ data: T | null; code: string }> {
    const who = this.s.me?.id, r = await this.call(method, path, body), ok = r.status >= 200 && r.status < 300 && who === this.s.me?.id;
    return { data: ok ? (r.data as T) : null, code: ok ? "" : r.status ? r.code : "network" };
  }
  /** Online only: a guest's order becomes an order, in the kitchen at once. */
  async accept(thread: string, draftId: string, orderId?: string) {
    const r = await this.talk<Order>("POST", `/chat/${thread}/accept`, orderId ? { draftId, orderId } : { draftId, newId: this.d.newId() });
    if (r.data) { this.put(r.data); this.saveSoon(); this.emit(); }
    return r;
  }
  /** Online only: money a provider reported. */
  async received() { const r = await this.call("GET", "/payments/received"); return r.status === 200 ? (r.data as MoneyView) : null; }
  /** Online only: this money is for this bill. Empty when it worked, or why not. */
  async match(moneyId: string, orderId: string): Promise<string> {
    if (this.q.entries.some((e) => !e.failed && e.op.orderId === orderId)) return "unsent";
    const who = this.s.me?.id, r = await this.call("POST", `/payments/received/${moneyId}/match`, { orderId });
    if (r.status < 200 || r.status >= 300) return r.status ? r.code : "network";
    if (who === this.s.me?.id) { this.put(r.data as Order); this.saveSoon(); this.emit(); }
    return "";
  }
  discount(orderId: string, amount: number, reason?: string) { this.run({ t: "discount", orderId, amount, reason: (amount > 0 && reason?.trim().slice(0, 100)) || undefined }); }
  /** Who carries it and how far it is; or a correction of the customer's details. */
  deliver(orderId: string, p: { step?: DeliveryStep; riderId?: string; customerName?: string; phone?: string; address?: string; place?: Place | null }) {
    this.run({ t: "deliver", orderId, at: this.time(), ...p, riderName: this.s.business?.delivery?.riders.find((r) => r.id === p.riderId)?.name });
  }
  void(orderId: string, reason: string) { this.run({ t: "void", orderId, reason: reason.trim() || undefined, at: this.time() }); }
  status(orderId: string, itemId: string, status: ItemStatus) { this.run({ t: "status", orderId, itemId, status, at: this.time() }); }
  /** The guest was told this time. */
  promise(orderId: string, from: number, to: number) { this.run({ t: "promise", orderId, from, to, at: this.time() }); }
  /** Online only: a station, or the whole kitchen, is behind by this many minutes; 0 = on time again. False when it was not saved. */
  async delay(categoryId: string | undefined, minutes: number) {
    const r = await this.call("PUT", "/kitchen/delay", { categoryId, minutes });
    if (r.status !== 200) return false;
    this.s = { ...this.s, business: r.data as Business }; this.saveSoon(); this.emit();
    return true;
  }
  /** Online only: where the riders' phones are now, and the key of Google's map if the server has one. */
  async places() { const r = await this.call("GET", "/delivery/places"); return r.status === 200 ? (r.data as { mapsKey?: string; now: number; riders: RiderPlace[] }) : null; }
  /** Online only: a new private link for a rider's phone. The old one stops working. */
  async riderLink(id: string) { const r = await this.call("POST", `/delivery/riders/${id}/link`, {}); return r.status === 200 || r.status === 201 ? (r.data as { path: string }).path : null; }
  /** Online only (SPEC §12). */
  attendance = (action?: "in" | "out") => (action ? this.call("POST", "/attendance/clock", { id: this.d.newId(), action }) : this.call("GET", "/attendance/me"));
}

export const openOrders = (l: Order[]) => l.filter((o) => !isClosed(o));
