// Connect: guests at a table or on their way write to the café, and staff answer from the till.
// The guest page is public, so three rules hold everywhere here: a visit sees an order only after a member of staff put it there; nothing a guest sends reaches the kitchen
// or a bill before somebody accepts it; and events carry only which conversation changed, never what was written.
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { NextRequest } from "next/server";
import type { Business, ChatThread, ChatView, GuestDraft, GuestLinks, GuestMessage, GuestView, Order } from "../lib/types.ts";
import { safeEqual, sha256, type BizRow, type StaffRow } from "./auth.ts";
import { all, emit, get, run } from "./db.ts";
import { ApiError, checkOrigin, conflict, id, money, notFound, optText, paused, text, unprocessable } from "./http.ts";
import { addItems, billOrder, createOrder, createOrderBody, loadOrder, sendOrder, type Result } from "./orders.ts";
import { answered, guestIssue } from "./desk.ts";
import { blocked, byCode, inCustomer } from "./platform.ts";
import { DAY } from "./time.ts";
import { toBusiness } from "./views.ts";

type Row = Record<string, unknown>;
const HOUR = 3600_000, KEEP = 30 * DAY;
/** How long an open page keeps working: without an order, and after its order was paid. */
const IDLE = 6 * HOUR, AFTER = 2 * HOUR;
interface Config { key: string; shop: boolean }
export const configOf = (biz: BizRow): Config | null => { const c = get<{ connect: string | null }>("SELECT connect FROM businesses WHERE id = ?", biz.id)?.connect; return c ? JSON.parse(c) as Config : null; };

// ---------- the links ----------
const short = (uuid: string) => Buffer.from(uuid.replace(/-/g, ""), "hex").toString("base64url"), long = (s: string) => { const h = Buffer.from(s, "base64url").toString("hex"); return h.length === 32 ? h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5") : ""; };
const seal = (key: string, what: string) => createHmac("sha256", key).update(what).digest().subarray(0, 16).toString("base64url");
/** t = a table, o = one order, s = order ahead. After the #, so it is not sent to a server by itself and lands in no log. */
const pathOf = (biz: BizRow, c: Config, kind: "t" | "o" | "s", what = "") => { const v = what && short(what); return `/g#${String(biz.code)}.${kind}${v}.${seal(c.key, `${kind}:${v}`)}`; };

export const connectBody = z.object({ shop: z.boolean().optional(), renew: z.boolean().optional() });
export function setConnect(biz: BizRow, b: z.infer<typeof connectBody> | null): Business {
  const old = configOf(biz), next: Config | null = b && { key: old && !b.renew ? old.key : randomBytes(32).toString("base64url"), shop: b.shop ?? old?.shop ?? false };
  run("UPDATE businesses SET connect = ? WHERE id = ?", next && JSON.stringify(next), biz.id);
  // New codes, or none: pages opened with the old ones stop as well.
  if (!next || b?.renew) run("UPDATE guest_visits SET closedAt = COALESCE(closedAt, ?) WHERE businessId = ?", Date.now(), biz.id);
  const business = toBusiness(get("SELECT * FROM businesses WHERE id = ?", biz.id)!);
  emit(biz.id, "business", biz.id, business);
  return business;
}
const need = (biz: BizRow) => { const c = configOf(biz); if (!c) throw conflict("connect_off", "Guest pages are switched off"); return c; };
export function links(biz: BizRow): GuestLinks {
  const c = need(biz);
  return { shop: c.shop ? pathOf(biz, c, "s") : undefined, tables: all<{ id: string; name: string; zone: string | null }>("SELECT id, name, zone FROM dining_tables WHERE businessId = ? AND archived = 0 AND active = 1 ORDER BY zone, name", biz.id).map((t) => ({ id: t.id, name: t.name, zone: t.zone ?? undefined, path: pathOf(biz, c, "t", t.id) })) };
}
export function orderLink(biz: BizRow, orderId: string) {
  const c = need(biz), o = loadOrder(biz.id, orderId);
  if (!o) throw notFound("Order");
  return { path: pathOf(biz, c, "o", orderId) };
}

// ---------- the guest ----------
const no = () => new ApiError(401, "unauthorized", "This page does not work any more. Scan the code again or ask the staff.");
const here = <X>(req: NextRequest, code: string, fn: (biz: BizRow, c: Config) => X): X => {
  checkOrigin(req);
  const customer = code && code.length <= 20 ? byCode(code) : undefined;
  if (!customer) throw no();
  return inCustomer(customer, () => {
    const biz = get<BizRow>("SELECT * FROM businesses WHERE id = ?", customer.id), c = biz && configOf(biz);
    if (!biz || !c) throw no();
    if (blocked()) throw paused();
    return fn(biz, c);
  });
};
// One café Wi-Fi is one address for many guests, so this only stops a flood.
const PER_HOUR = 60, hits = ((globalThis as Record<string, unknown>).__delveGuests ??= new Map<string, number[]>()) as Map<string, number[]>;
function calm(req: NextRequest, now: number) {
  const ip = (process.env.TRUST_PROXY === "1" && (req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim())) || "direct", l = (hits.get(ip) ?? []).filter((t) => now - t < HOUR);
  if (l.length >= PER_HOUR) throw new ApiError(429, "rate_limited", "Too many pages were opened from this network. Ask the staff.", { "Retry-After": "600" });
  if (hits.size > 5000) hits.clear();
  hits.set(ip, [...l, now]);
}
export const openBody = z.object({ link: z.string().max(120) });
/** Scanning a code, or opening a link, begins a visit of its own. A table's page starts empty: whoever sat there before stays private. */
export function openVisit(req: NextRequest, link: string, now = Date.now()): { token: string } {
  const [code, what = "", sig = ""] = link.split(".");
  return here(req, code, (biz, c) => {
    const kind = what[0], v = what.slice(1);
    if (!"tos".includes(kind ?? "-") || !safeEqual(seal(c.key, `${kind}:${v}`), sig)) throw no();
    let tableId: string | null = null, orderId: string | null = null;
    if (kind === "t") { tableId = long(v); if (!get("SELECT 1 FROM dining_tables WHERE id = ? AND businessId = ? AND archived = 0", tableId, biz.id)) throw no(); }
    if (kind === "o") { orderId = long(v); const o = loadOrder(biz.id, orderId); if (!o || o.status === "void" || (o.closedAt && now - o.closedAt > DAY)) throw no(); }
    if (kind === "s" && !c.shop) throw no();
    calm(req, now);
    run("UPDATE issues SET text = NULL WHERE text IS NOT NULL AND createdAt < ?", now - KEEP); run("DELETE FROM guest_messages WHERE at < ?", now - KEEP); run("DELETE FROM guest_visits WHERE createdAt < ?", now - KEEP);
    const token = randomBytes(24).toString("base64url");
    run("INSERT INTO guest_visits (id, businessId, digest, kind, tableId, orderId, createdAt) VALUES (?,?,?,?,?,?,?)", randomUUID(), biz.id, sha256(token), kind === "t" ? "table" : kind === "o" ? "order" : "shop", tableId, orderId, now);
    return { token: `${String(biz.code)}.${token}` };
  });
}

export interface Visit { id: string; kind: "table" | "shop" | "order"; tableId: string | null; orderId: string | null; name: string | null; phone: string | null; createdAt: number; closedAt: number | null }
export interface Guest { biz: BizRow; visit: Visit; now: number }
export function asGuest<X>(req: NextRequest, fn: (g: Guest) => X, now = Date.now()): X {
  const [code, token] = (req.headers.get("x-delve-guest") ?? "").split(".");
  if (!token || token.length > 100) throw no();
  return here(req, code, (biz) => {
    const v = get<Visit & Row>("SELECT * FROM guest_visits WHERE digest = ? AND businessId = ?", sha256(token), biz.id);
    if (!v || v.closedAt) throw no();
    const o = v.orderId ? loadOrder(biz.id, v.orderId) : null, last = o?.closedAt ?? 0;
    if (o ? o.status === "void" || (last && now - last > (v.kind === "table" ? AFTER : DAY)) : now - v.createdAt > (v.kind === "table" ? IDLE : DAY)) throw no();
    return fn({ biz, visit: v, now });
  });
}
const toMessage = (r: Row): GuestMessage => ({ id: r.id as string, from: r.staffId ? "staff" : "guest", name: (r.staffName as string | null) ?? undefined, kind: r.kind as GuestMessage["kind"], text: r.text as string, at: r.at as number, seen: !!r.readAt });
const messages = (thread: string, businessId: string) => all("SELECT m.*, s.name AS staffName FROM (SELECT * FROM guest_messages WHERE thread = ? AND businessId = ? ORDER BY seq DESC LIMIT 100) m LEFT JOIN staff s ON s.id = m.staffId ORDER BY m.seq", thread, businessId).map(toMessage);
const draftOf = (visitId: string): GuestDraft | undefined => { const d = get<{ draft: string | null }>("SELECT draft FROM guest_visits WHERE id = ?", visitId)?.draft; return d ? JSON.parse(d) as GuestDraft : undefined; };

export function guestView({ biz, visit, now }: Guest): GuestView {
  // Asked every few seconds, so it writes only when there is something new.
  if (get("SELECT 1 FROM guest_messages WHERE thread = ? AND staffId IS NOT NULL AND readAt IS NULL", visit.id)) { run("UPDATE guest_messages SET readAt = ? WHERE thread = ? AND staffId IS NOT NULL AND readAt IS NULL", now, visit.id); tell(biz, visit.id, now); }
  const v = get<Visit & Row>("SELECT * FROM guest_visits WHERE id = ?", visit.id)!, o = v.orderId ? loadOrder(biz.id, v.orderId) : null, lines = o?.items.filter((i) => !i.voided) ?? [];
  const cook = lines.filter((i) => i.status === "new" || i.status === "preparing").length, ready = lines.filter((i) => i.status === "ready").length;
  return {
    now, business: { name: biz.name, phone: (biz.phone as string | null) ?? undefined, code: String(biz.code) }, kind: v.kind, name: v.name ?? undefined, phone: v.phone ?? undefined,
    table: v.tableId ? get<{ name: string }>("SELECT name FROM dining_tables WHERE id = ?", v.tableId)?.name : undefined,
    // Only what is on the customer's own bill: no staff, no notes from the kitchen, no other order.
    order: o ? { number: o.number, status: o.status, step: cook ? "cooking" : ready ? "ready" : lines.some((i) => i.sentAt) ? "served" : "open", items: lines.map((i) => ({ name: i.name, qty: i.qty, unitPrice: i.unitPrice })), discount: o.discount, total: o.total, paid: Math.min(o.paid, o.total), promise: o.promise && cook ? { from: o.promise.from, to: o.promise.to } : undefined } : undefined,
    issue: guestIssue(v.id), draft: draftOf(v.id), messages: messages(v.id, biz.id),
    menu: {
      categories: all<{ id: string; name: string }>("SELECT id, name FROM categories WHERE businessId = ? AND active = 1 ORDER BY sort, name", biz.id).map((c) => ({ id: c.id, name: c.name })),
      products: all<Row>("SELECT * FROM products WHERE businessId = ? AND active = 1 ORDER BY name", biz.id).map((p) => ({ id: p.id as string, categoryId: p.categoryId as string, name: p.name as string, price: p.price as number, available: !!p.available, picture: (p.picture as string | null) ?? undefined })),
    },
  };
}
const tell = (biz: BizRow, thread: string, now: number) => emit(biz.id, "chat", thread, { id: thread }, undefined, now);
/** The same message id again is the same message: a guest's phone may send it twice. */
export function putMessage(biz: BizRow, thread: string, m: { id: string; kind?: GuestMessage["kind"]; text: string; staffId?: string }, now: number): boolean {
  const old = get<{ thread: string }>("SELECT thread FROM guest_messages WHERE id = ?", m.id);
  if (old) { if (old.thread !== thread) throw conflict("id_conflict", "Message id already in use"); return false; }
  run("INSERT INTO guest_messages (id, businessId, thread, staffId, kind, text, at) VALUES (?,?,?,?,?,?,?)", m.id, biz.id, thread, m.staffId ?? null, m.kind ?? "text", m.text, now);
  tell(biz, thread, now);
  return true;
}
export function patient({ visit, now }: Guest) {
  if (get<{ c: number }>("SELECT COUNT(*) c FROM guest_messages WHERE thread = ? AND staffId IS NULL AND at > ?", visit.id, now - 5 * 60_000)!.c >= 20) throw new ApiError(429, "rate_limited", "Please wait for an answer first.", { "Retry-After": "60" });
}
export const messageBody = z.object({ id, text: text(500) });
export function guestSays(g: Guest, b: z.infer<typeof messageBody>) { patient(g); putMessage(g.biz, g.visit.id, { id: b.id, text: b.text }, g.now); return guestView(g); }
export const billBody = z.object({ id });
/** Asks for the bill. When the order is on this page and nothing is unsent, the counter sees it as waiting for payment, as if the waiter had asked. */
export function guestBill(g: Guest, b: z.infer<typeof billBody>) {
  patient(g);
  const o = g.visit.orderId ? loadOrder(g.biz.id, g.visit.orderId) : null;
  if (putMessage(g.biz, g.visit.id, { id: b.id, kind: "bill", text: "" }, g.now) && o?.status === "open" && o.items.some((i) => !i.voided) && !o.items.some((i) => !i.voided && i.status === "draft")) billOrder(g.biz, o.id, g.now);
  return guestView(g);
}
export const guestOrderBody = z.object({ id, items: z.array(z.object({ productId: id, qty: z.number().int().min(1).max(20), note: optText(100), unitPrice: money })).min(1).max(30), name: optText(60), phone: optText(30) });
export function guestOrder(g: Guest, b: z.infer<typeof guestOrderBody>) {
  patient(g);
  const { biz, visit, now } = g, waiting = draftOf(visit.id);
  if (get("SELECT 1 FROM guest_messages WHERE id = ?", b.id)) return guestView(g);
  if (waiting) throw conflict("draft_waiting", "The last order is still waiting for an answer");
  const o = visit.orderId ? loadOrder(biz.id, visit.orderId) : null;
  if (visit.kind === "order" || (o && o.status !== "open" && o.status !== "billing")) throw conflict("order_closed", "Ask the staff to add something to this order");
  const name = b.name ?? visit.name ?? undefined, phone = b.phone ?? visit.phone ?? undefined;
  if (visit.kind === "shop" && (!name || !phone)) throw unprocessable("name and phone are required");
  const items = b.items.map((i) => {
    const p = get<{ name: string; price: number; available: number }>("SELECT name, price, available FROM products WHERE id = ? AND businessId = ? AND active = 1", i.productId, biz.id);
    if (!p) throw unprocessable("Unknown product");
    if (!p.available) throw conflict("product_unavailable", `${p.name} is not available`);
    if (p.price !== i.unitPrice) throw conflict("price_changed", `The price of ${p.name} has changed`);
    return { id: randomUUID(), productId: i.productId, name: p.name, qty: i.qty, unitPrice: p.price, note: i.note };
  });
  run("UPDATE guest_visits SET draft = ?, name = ?, phone = ? WHERE id = ?", JSON.stringify({ id: b.id, items, at: now } satisfies GuestDraft), name ?? null, phone ?? null, visit.id);
  putMessage(biz, visit.id, { id: b.id, kind: "order", text: items.map((i) => `${i.qty} × ${i.name}${i.note ? ` (${i.note})` : ""}`).join(", ") }, now);
  return guestView(g);
}
/** The photograph of a dish, large for its own page. The menu is public while guest pages are on. */
export function guestPicture(req: NextRequest, code: string, productId: string, large = false) {
  return here(req, code, (biz) => { const p = get<{ small: Uint8Array }>(`SELECT ${large ? "data" : "small"} small FROM product_pictures WHERE productId = ? AND businessId = ?`, productId, biz.id); if (!p) throw notFound("Picture"); return p.small; });
}

// ---------- the staff ----------
/** Two conversations among staff, always there. */
export const ROOMS = ["team", "kitchen"] as const;
const isRoom = (t: string): t is (typeof ROOMS)[number] => (ROOMS as readonly string[]).includes(t);
const seller = (s: StaffRow) => ["waiter", "cashier", "manager", "owner"].includes(s.role);
/** Guests write to those who serve and take money; the kitchen has the staff rooms. */
function may(biz: BizRow, staff: StaffRow, thread: string): Visit | null {
  if (isRoom(thread)) return null;
  const v = seller(staff) && id.safeParse(thread).success ? get<Visit & Row>("SELECT * FROM guest_visits WHERE id = ? AND businessId = ?", thread, biz.id) : undefined;
  if (!v) throw notFound("Conversation");
  return v;
}
function threadOf(biz: BizRow, staff: StaffRow, t: string, v: Visit | null): ChatThread {
  const last = get<Row>("SELECT m.*, s.name AS staffName FROM guest_messages m LEFT JOIN staff s ON s.id = m.staffId WHERE m.thread = ? AND m.businessId = ? ORDER BY m.seq DESC LIMIT 1", t, biz.id);
  const unread = v ? get<{ c: number }>("SELECT COUNT(*) c FROM guest_messages WHERE thread = ? AND staffId IS NULL AND readAt IS NULL", t)!.c
    : get<{ c: number }>("SELECT COUNT(*) c FROM guest_messages m WHERE m.thread = ? AND m.businessId = ? AND m.staffId <> ? AND m.seq > COALESCE((SELECT seq FROM room_reads WHERE staffId = ? AND thread = ?), 0) AND m.at > ?", t, biz.id, staff.id, staff.id, t, Date.now() - DAY)!.c;
  const o = v?.orderId ? get<{ number: number; status: Order["status"] }>("SELECT number, status FROM orders WHERE id = ?", v.orderId) : undefined;
  return {
    id: t, kind: v?.kind ?? "staff", table: v?.tableId ? get<{ name: string }>("SELECT name FROM dining_tables WHERE id = ?", v.tableId)?.name : undefined, tableId: v?.tableId ?? undefined, name: v?.name ?? undefined, phone: v?.phone ?? undefined,
    orderId: v?.orderId ?? undefined, orderNumber: o?.number, orderStatus: o?.status, unread, last: last && toMessage(last), draft: v ? draftOf(t) : undefined, open: !v || !v.closedAt,
  };
}
export function chatView(biz: BizRow, staff: StaffRow, now = Date.now()): ChatView {
  // A page nobody wrote from is no conversation.
  const guests = seller(staff) ? all<Visit & Row>("SELECT v.*, (SELECT MAX(seq) FROM guest_messages WHERE thread = v.id) last FROM guest_visits v WHERE v.businessId = ? AND last IS NOT NULL AND v.createdAt > ? ORDER BY last DESC LIMIT 60", biz.id, now - 2 * DAY) : [];
  const threads = [...guests.map((v) => threadOf(biz, staff, v.id, v)), ...ROOMS.map((r) => threadOf(biz, staff, r, null))];
  return { threads, unread: threads.reduce((n, t) => n + t.unread, 0) };
}
export function chat(biz: BizRow, staff: StaffRow, thread: string, read = true, now = Date.now()) {
  const v = may(biz, staff, thread), list = messages(thread, biz.id);
  if (read) {
    if (v) { if (Number(run("UPDATE guest_messages SET readAt = ? WHERE thread = ? AND staffId IS NULL AND readAt IS NULL", now, thread).changes)) tell(biz, thread, now); }
    else run("INSERT INTO room_reads (staffId, businessId, thread, seq) VALUES (?, ?, ?, (SELECT COALESCE(MAX(seq), 0) FROM guest_messages WHERE thread = ? AND businessId = ?)) ON CONFLICT(staffId, thread) DO UPDATE SET seq = excluded.seq", staff.id, biz.id, thread, thread, biz.id);
  }
  return { thread: threadOf(biz, staff, thread, v), messages: list };
}
const reach = (v: Visit | null) => { if (v?.closedAt) throw conflict("visit_closed", "This guest's page is closed"); };
export function staffSays(biz: BizRow, staff: StaffRow, thread: string, b: z.infer<typeof messageBody>, now = Date.now()) {
  const v = may(biz, staff, thread);
  reach(v);
  if (putMessage(biz, thread, { id: b.id, text: b.text, staffId: staff.id }, now) && v) answered(biz, staff, thread, now);
  return chat(biz, staff, thread, true, now);
}
export const linkBody = z.object({ orderId: id });
/** From here the guest sees this order on their page. For a table's page it must be a bill of that table. */
export function showOrder(biz: BizRow, staff: StaffRow, thread: string, orderId: string, now = Date.now()) {
  const v = may(biz, staff, thread), o = loadOrder(biz.id, orderId);
  if (!v || !o) throw notFound("Order");
  reach(v);
  if (o.status === "void" || o.status === "paid") throw conflict("order_closed", `Order is already ${o.status}`);
  if (v.kind === "order" ? v.orderId !== orderId : v.kind === "table" && o.tableId !== v.tableId) throw unprocessable("This order is not from this guest's table");
  if (v.orderId !== orderId) { run("UPDATE guest_visits SET orderId = ? WHERE id = ?", orderId, thread); putMessage(biz, thread, { id: randomUUID(), kind: "shown", text: String(o.number), staffId: staff.id }, now); }
  return chat(biz, staff, thread, true, now);
}
/** `orderId` = add it to this open order; `newId` = make a new one with this id. */
export const acceptBody = z.object({ draftId: id, orderId: id.optional(), newId: id.optional() }).refine((b) => !!b.orderId !== !!b.newId, "either orderId or newId");
/** Only now does it become an order: made by the member of staff who accepts, under the same rules as their own. */
export function acceptDraft(biz: BizRow, staff: StaffRow, thread: string, b: z.infer<typeof acceptBody>, now = Date.now()): Result {
  const v = may(biz, staff, thread), d = v && draftOf(thread);
  if (!v) throw notFound("Conversation");
  reach(v);
  if (!d || d.id !== b.draftId) {
    const done = loadOrder(biz.id, b.orderId ?? b.newId!);   // accepted on another till a moment ago, or this answer was lost
    if (done && v.orderId === done.id) return { order: done, created: false };
    throw conflict("draft_gone", "This order was already answered");
  }
  const items = d.items.map(({ id, productId, qty, note, unitPrice }) => ({ id, productId, qty, note, unitPrice }));
  let orderId = b.orderId;
  if (orderId) {
    const o = loadOrder(biz.id, orderId);
    if (!o) throw notFound("Order");
    if (v.kind === "table" ? o.tableId !== v.tableId : o.id !== v.orderId) throw unprocessable("This order is not from this guest");
    addItems(biz, orderId, { items }, now);
  } else {
    orderId = b.newId!;
    createOrder(biz, staff, createOrderBody.parse({ id: orderId, type: v.kind === "table" ? "dine_in" : "takeaway", tableId: v.tableId, customerName: v.name, items }), now);
  }
  const r = sendOrder(biz, orderId, now);
  run("UPDATE guest_visits SET draft = NULL, orderId = ? WHERE id = ?", orderId, thread);
  putMessage(biz, thread, { id: randomUUID(), kind: "accepted", text: String(r.order.number), staffId: staff.id }, now);
  return { order: r.order, created: true };
}
export const declineBody = z.object({ draftId: id, text: optText(300) });
export function declineDraft(biz: BizRow, staff: StaffRow, thread: string, b: z.infer<typeof declineBody>, now = Date.now()) {
  const v = may(biz, staff, thread), d = v && draftOf(thread);
  if (!d || d.id !== b.draftId) throw conflict("draft_gone", "This order was already answered");
  run("UPDATE guest_visits SET draft = NULL WHERE id = ?", thread);
  putMessage(biz, thread, { id: randomUUID(), kind: "declined", text: b.text ?? "", staffId: staff.id }, now);
  return chat(biz, staff, thread, true, now);
}
/** Ends a guest's page, for example when someone writes nonsense. */
export function closeVisit(biz: BizRow, staff: StaffRow, thread: string, now = Date.now()) {
  if (!may(biz, staff, thread)) throw notFound("Conversation");
  run("UPDATE guest_visits SET closedAt = COALESCE(closedAt, ?), draft = NULL WHERE id = ?", now, thread);
  tell(biz, thread, now);
  return chat(biz, staff, thread, true, now);
}
