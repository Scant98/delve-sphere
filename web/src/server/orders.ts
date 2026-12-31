import { z } from "zod";
import { PAYMENT_METHODS, type PayRequest, type Promised, type Delivery, type DeliverySetup, type Order, type OrderAction, type OrderItem, type OrderStatus, type Payment, type PaymentMethod, type Receipt, type Role } from "../lib/types.ts";
import { vatOf } from "../lib/money.ts";
import { all, bool, emit, get, run } from "./db.ts";
import { conflict, forbidden, notFound, unprocessable, id, money, optText, text } from "./http.ts";
import { enabledMethods, opt } from "./views.ts";
import { VERTICALS } from "./verticals.ts";
import { eatDate } from "./time.ts";
import { postSales } from "./books/sales.ts";
import type { BizRow, StaffRow } from "./auth.ts";

type R = Record<string, unknown>;

// ---------- inputs ----------
const itemInput = z.object({ id, productId: id, qty: z.number().int().min(1).max(999), note: optText(200), unitPrice: money.optional() });
const uniqueIds = (items: { id: string }[]) => new Set(items.map((i) => i.id)).size === items.length;
export const place = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
export const createOrderBody = z.object({
  id, type: z.enum(["dine_in", "takeaway", "counter"]), tableId: id.nullish(), customerName: optText(100), note: optText(300),
  items: z.array(itemInput).max(100).default([]).refine(uniqueIds, "duplicate item ids"),
  /** `fee` is what the customer was told, `feeId` the id of its line. */
  delivery: z.object({ place: place.nullish(), phone: text(30), area: text(40), address: optText(200), fee: money, feeId: id, dueAt: z.number().int().min(0).max(1e14).nullish().transform((v) => v ?? undefined) }).nullish(),
});
export const deliveryBody = z.object({
  step: z.enum(["waiting", "out", "done"]).optional(), riderId: id.optional(),
  customerName: text(100).optional(), phone: text(30).optional(), address: z.string().trim().max(200).optional(), place: place.nullish(),
}).refine((b) => Object.values(b).some((v) => v !== undefined), "nothing to change");
export const addItemsBody = z.object({ items: z.array(itemInput).min(1).max(100).refine(uniqueIds, "duplicate item ids") });
export const patchItemBody = z.object({ qty: z.number().int().min(1).max(999).optional(), note: z.string().trim().max(200).nullish(), voided: z.boolean().optional() })
  .refine((b) => b.qty !== undefined || b.note !== undefined || b.voided !== undefined, "nothing to change");
export const statusBody = z.object({ status: z.enum(["preparing", "ready", "served"]) });
export const paymentBody = z.object({
  id, method: z.enum(PAYMENT_METHODS),
  amount: money.min(1), reference: optText(100),
});
export const voidBody = z.object({ reason: optText(200) });
export const discountBody = z.object({ amount: money, reason: optText(100) });

// ---------- loading ----------
const itemOf = (r: R): OrderItem => ({
  id: r.id as string, productId: r.productId as string, name: r.name as string, unitPrice: r.unitPrice as number, qty: r.qty as number,
  note: opt(r.note), status: r.status as OrderItem["status"], voided: bool(r.voided), sentAt: opt(r.sentAt), readyAt: opt(r.readyAt),
});
const payOf = (r: R): Payment => ({
  id: r.id as string, method: r.method as Payment["method"], amount: r.amount as number, reference: opt(r.reference),
  staffId: r.staffId as string, createdAt: r.createdAt as number,
});

function build(o: R): Order {
  const rate = (o.vatRate ?? o.bizRate) as number;
  return {
    id: o.id as string, number: o.number as number, type: o.type as Order["type"], tableId: opt(o.tableId), staffId: o.staffId as string,
    staffName: opt(o.staffName), customerName: opt(o.customerName), note: opt(o.note), status: o.status as OrderStatus,
    items: all("SELECT * FROM order_items WHERE orderId = ? ORDER BY rowid", o.id as string).map(itemOf),
    payments: all("SELECT * FROM payments WHERE orderId = ? ORDER BY createdAt, rowid", o.id as string).map(payOf),
    subtotal: (o.total as number) + (o.discount as number), discount: o.discount as number, discountReason: opt(o.discountReason),
    total: o.total as number, vat: vatOf(o.total as number, rate), vatRatePercent: rate, paid: o.paid as number,
    createdAt: o.createdAt as number, updatedAt: o.updatedAt as number, closedAt: opt(o.closedAt), receiptNo: opt(o.receiptNo), voidReason: opt(o.voidReason),
    delivery: typeof o.delivery === "string" ? JSON.parse(o.delivery) as Delivery : undefined,
    promise: typeof o.promise === "string" ? JSON.parse(o.promise) as Promised : undefined,
    requests: asked(o.id as string),
  };
}
const asked = (orderId: string): PayRequest[] | undefined => { const l = all<PayRequest & R>("SELECT id, method, amount, staffId, createdAt FROM pay_requests WHERE orderId = ? AND status = 'pending' ORDER BY createdAt, rowid", orderId); return l.length ? l.map((r) => ({ ...r })) : undefined; };
/** A closed order waits for nothing. Money that comes later is shown as belonging to no bill. */
const stopAsking = (orderId: string, now: number) => run("UPDATE pay_requests SET status = 'cancelled', closedAt = ? WHERE orderId = ? AND status = 'pending'", now, orderId);
const SEL = "SELECT o.*, b.vatRatePercent AS bizRate, (SELECT name FROM staff WHERE id = o.staffId) AS staffName FROM orders o JOIN businesses b ON b.id = o.businessId";
export const loadOrder = (businessId: string, orderId: string): Order | null => {
  const o = get(`${SEL} WHERE o.id = ? AND o.businessId = ?`, orderId, businessId);
  return o ? build(o) : null;
};
export const loadOrders = (where: string, ...p: (string | number)[]): Order[] => all(`${SEL} WHERE ${where}`, ...p).map(build);

// ---------- helpers ----------
function mustOrder(biz: BizRow, orderId: string): R {
  const o = get(`SELECT * FROM orders WHERE id = ? AND businessId = ?`, orderId, biz.id);
  if (!o) throw notFound("Order");
  return o;
}
const open = (o: R) => o.status === "open" || o.status === "billing";
const mustBeOpen = (o: R) => { if (!open(o)) throw conflict("order_closed", `Order is already ${o.status}`); };

const subtotalOf = (orderId: string) => get<{ s: number }>("SELECT COALESCE(SUM(qty * unitPrice), 0) s FROM order_items WHERE orderId = ? AND voided = 0", orderId)!.s;

/** Recompute money from the rows: discount is clamped to the subtotal (SPEC §3), total = subtotal - discount. */
function save(biz: BizRow, orderId: string, action: OrderAction, now: number): Order {
  const sub = subtotalOf(orderId);
  run(`UPDATE orders SET updatedAt = ?, discount = MIN(discount, ?), discountReason = CASE WHEN MIN(discount, ?) > 0 THEN discountReason END,
       total = ? - MIN(discount, ?), paid = COALESCE((SELECT SUM(amount) FROM payments WHERE orderId = ?), 0) WHERE id = ?`,
    now, sub, sub, sub, sub, orderId, orderId);
  const order = loadOrder(biz.id, orderId)!;
  emit(biz.id, "order", orderId, order, action, now);
  return order;
}

/** An id sent by a client may already exist: same business+order = replay, anywhere else = conflict (never reveal other tenants' data). */
function itemReplay(biz: BizRow, orderId: string, itemId: string): boolean {
  const e = get<{ orderId: string; businessId: string }>("SELECT orderId, businessId FROM order_items WHERE id = ?", itemId);
  if (!e) return false;
  if (e.businessId === biz.id && e.orderId === orderId) return true;
  throw conflict("id_conflict", "Item id already in use");
}

function insertItems(biz: BizRow, orderId: string, items: z.infer<typeof itemInput>[]) {
  for (const it of items) {
    const p = get("SELECT * FROM products WHERE id = ? AND businessId = ? AND active = 1", it.productId, biz.id);
    if (!p) throw unprocessable(`Unknown product ${it.productId}`);
    if (!bool(p.available)) throw conflict("product_unavailable", `${p.name} is not available`);
    // The price the customer was told, when the client sends it. An offline sale must not quietly change price on arrival.
    if (it.unitPrice !== undefined && it.unitPrice !== p.price) throw conflict("price_changed", `The price of ${p.name} has changed`);
    run("INSERT INTO order_items (id, orderId, businessId, productId, name, unitPrice, qty, note, status, needsPrep) VALUES (?,?,?,?,?,?,?,?, 'draft', ?)",
      it.id, orderId, biz.id, p.id as string, p.name as string, p.price as number, it.qty, it.note ?? null, p.needsPrep as number);
  }
}

// ---------- commands (each runs inside tx() in the route; results are { order, created }) ----------
export interface Result { order: Order; created: boolean }

export function createOrder(biz: BizRow, staff: StaffRow, b: z.infer<typeof createOrderBody>, now = Date.now()): Result {
  const existing = get<{ businessId: string }>("SELECT businessId FROM orders WHERE id = ?", b.id);
  if (existing) {
    if (existing.businessId !== biz.id) throw conflict("id_conflict", "Order id already in use");
    return { order: loadOrder(biz.id, b.id)!, created: false };
  }
  const v = VERTICALS[biz.vertical];
  if (!v.orderTypes.includes(b.type)) throw unprocessable(`Order type ${b.type} is not available for ${biz.vertical}`);
  let tableId: string | null = null;
  if (b.type === "dine_in") {
    if (!v.tables) throw unprocessable("Tables are not enabled for this business");
    if (!b.tableId) throw unprocessable("tableId is required for dine_in orders");
    if (!get("SELECT id FROM dining_tables WHERE id = ? AND businessId = ? AND archived = 0", b.tableId, biz.id)) throw unprocessable("Unknown table");
    tableId = b.tableId;
  }
  const to = b.delivery ? newDelivery(biz, staff, b) : null;
  const number = get<{ n: number }>("UPDATE businesses SET orderSeq = orderSeq + 1 WHERE id = ? RETURNING orderSeq AS n", biz.id)!.n;
  run("INSERT INTO orders (id, businessId, number, type, tableId, staffId, customerName, note, status, createdAt, updatedAt, delivery) VALUES (?,?,?,?,?,?,?,?, 'open', ?, ?, ?)",
    b.id, biz.id, number, b.type, tableId, staff.id, b.customerName ?? null, b.note ?? null, now, now, to && JSON.stringify(to));
  for (const it of b.items) if (get("SELECT 1 FROM order_items WHERE id = ?", it.id)) throw conflict("id_conflict", "Item id already in use");
  insertItems(biz, b.id, b.items);
  if (b.delivery?.fee) addFee(biz, b.id, b.delivery.feeId, b.delivery.area, b.delivery.fee);
  return { order: save(biz, b.id, "created", now), created: true };
}

// ---------- deliveries: a takeaway order that somebody brings ----------
const desk: Role[] = ["cashier", "manager", "owner"];
export const setupOf = (biz: BizRow): DeliverySetup => JSON.parse(get<{ d: string | null }>("SELECT delivery d FROM businesses WHERE id = ?", biz.id)?.d ?? '{"areas":[],"riders":[]}');

function newDelivery(biz: BizRow, staff: StaffRow, b: z.infer<typeof createOrderBody>): Delivery {
  const d = b.delivery!;
  if (!desk.includes(staff.role)) throw forbidden();
  if (b.type !== "takeaway") throw unprocessable("Only a takeaway order can be delivered");
  if (!b.customerName) throw unprocessable("customerName is required for a delivery");
  if (!b.items.length) throw conflict("empty_order", "A delivery needs at least one item");
  // As with product prices: an order made offline must not change price when it arrives.
  if (setupOf(biz).areas.find((a) => a.name === d.area)?.fee !== d.fee) throw conflict("price_changed", `The delivery fee for ${d.area} has changed`);
  return { phone: d.phone, area: d.area, address: d.address, dueAt: d.dueAt, lat: d.place?.lat, lng: d.place?.lng };
}
/** The fee is an ordinary line, so totals, VAT, receipts, books and older apps need no rule of their own. Its product carries the business's id and is never on the menu. */
function addFee(biz: BizRow, orderId: string, feeId: string, area: string, fee: number) {
  if (get("SELECT 1 FROM order_items WHERE id = ?", feeId)) throw conflict("id_conflict", "Item id already in use");
  run("INSERT OR IGNORE INTO categories (id, businessId, name, active) VALUES (?, ?, 'Delivery', 0)", biz.id, biz.id);
  run("INSERT OR IGNORE INTO products (id, businessId, categoryId, name, price, available, needsPrep, active) VALUES (?, ?, ?, 'Delivery', 0, 0, 0, 0)", biz.id, biz.id, biz.id);
  run("INSERT INTO order_items (id, orderId, businessId, productId, name, unitPrice, qty, status, needsPrep) VALUES (?,?,?,?,?,?, 1, 'draft', 0)", feeId, orderId, biz.id, biz.id, `Delivery: ${area}`, fee);
}

/** Who carries it and how far it is. Allowed after payment too: people often pay by phone before the food arrives. */
export function setDelivery(biz: BizRow, orderId: string, b: z.infer<typeof deliveryBody>, now = Date.now()): Result {
  const o = mustOrder(biz, orderId);
  if (o.status === "void") throw conflict("order_closed", "Order was voided");
  if (typeof o.delivery !== "string") throw conflict("not_delivery", "This order is not a delivery");
  const was = JSON.parse(o.delivery) as Delivery, d = { ...was };
  if (b.phone) d.phone = b.phone;
  if (b.address !== undefined) d.address = b.address || undefined;
  if (b.place !== undefined) { d.lat = b.place?.lat; d.lng = b.place?.lng; }
  if (b.riderId && b.riderId !== d.riderId) {
    const r = setupOf(biz).riders.find((x) => x.id === b.riderId);
    if (!r) throw unprocessable("Unknown rider");
    d.riderId = r.id; d.riderName = r.name;
  }
  if (b.step === "waiting") { delete d.outAt; delete d.doneAt; }
  if (b.step === "out") {
    if (!d.riderId) throw unprocessable("riderId is required");
    if (get("SELECT 1 FROM order_items WHERE orderId = ? AND status = 'draft' AND voided = 0", orderId)) throw conflict("unsent_items", "Send the new items to the kitchen first");
    d.outAt ??= now; delete d.doneAt;
  }
  if (b.step === "done") {
    if (!d.outAt) throw conflict("invalid_transition", "The order has not left yet");
    d.doneAt ??= now;
  }
  const name = b.customerName ?? (o.customerName as string), text = JSON.stringify(d);
  if (text === JSON.stringify(was) && name === o.customerName) return { order: loadOrder(biz.id, orderId)!, created: false };
  // Food that left is no longer the kitchen's.
  if (b.step === "out") run("UPDATE order_items SET status = 'served', readyAt = CASE WHEN needsPrep = 1 THEN COALESCE(readyAt, ?) END WHERE orderId = ? AND voided = 0", now, orderId);
  run("UPDATE orders SET delivery = ?, customerName = ? WHERE id = ?", text, name, orderId);
  return { order: save(biz, orderId, "delivery", now), created: false };
}

export function addItems(biz: BizRow, orderId: string, b: z.infer<typeof addItemsBody>, now = Date.now()): Result {
  const o = mustOrder(biz, orderId);
  const fresh = b.items.filter((it) => !itemReplay(biz, orderId, it.id));
  if (!fresh.length) return { order: loadOrder(biz.id, orderId)!, created: false };   // pure replay: no side effects
  mustBeOpen(o);
  insertItems(biz, orderId, fresh);
  if (o.status === "billing") run("UPDATE orders SET status = 'open' WHERE id = ?", orderId);
  return { order: save(biz, orderId, "items_added", now), created: true };
}

const adminRoles: Role[] = ["manager", "owner"];
export function patchItem(biz: BizRow, staff: StaffRow, orderId: string, itemId: string, b: z.infer<typeof patchItemBody>, now = Date.now()): Result {
  const o = mustOrder(biz, orderId);
  mustBeOpen(o);
  const it = get("SELECT * FROM order_items WHERE id = ? AND orderId = ?", itemId, orderId);
  if (!it) throw notFound("Item");
  const admin = adminRoles.includes(staff.role);
  if (admin ? it.status === "served" : it.status !== "draft") throw forbidden(admin ? "Served items cannot be changed" : "Only draft items can be changed; ask a manager");
  const qty = b.qty ?? (it.qty as number);
  const note = b.note === undefined ? (it.note as string | null) : b.note || null;
  const voided = b.voided === undefined ? (it.voided as number) : b.voided ? 1 : 0;
  if (qty === it.qty && note === it.note && voided === it.voided) return { order: loadOrder(biz.id, orderId)!, created: false };
  run("UPDATE order_items SET qty = ?, note = ?, voided = ? WHERE id = ?", qty, note, voided, itemId);
  const order = save(biz, orderId, "item_updated", now);
  if (order.total < order.paid) throw conflict("has_payments", "Cannot reduce the total below the amount already paid");
  return { order, created: false };
}

/** draft -> new (kitchen) or served (no prep). Returns how many items moved. */
function sendDrafts(orderId: string, now: number): number {
  const drafts = all<{ id: string; needsPrep: number }>("SELECT id, needsPrep FROM order_items WHERE orderId = ? AND status = 'draft' AND voided = 0", orderId);
  for (const d of drafts) run("UPDATE order_items SET status = ?, sentAt = ? WHERE id = ?", d.needsPrep ? "new" : "served", now, d.id);
  return drafts.length;
}

export function sendOrder(biz: BizRow, orderId: string, now = Date.now()): Result {
  mustBeOpen(mustOrder(biz, orderId));
  if (!sendDrafts(orderId, now)) throw conflict("nothing_to_send", "No draft items to send");
  return { order: save(biz, orderId, "sent", now), created: false };
}

const RANK = { new: 1, preparing: 2, ready: 3, served: 4 } as const;
export function setItemStatus(biz: BizRow, staff: StaffRow, orderId: string, itemId: string, status: "preparing" | "ready" | "served", now = Date.now()): Result {
  const kitchenSide = status !== "served";
  const allowed: Role[] = kitchenSide ? ["kitchen", "manager", "owner"] : ["waiter", "cashier", "manager", "owner"];
  if (!allowed.includes(staff.role)) throw forbidden();
  if (mustOrder(biz, orderId).status === "void") throw conflict("order_closed", "Order was voided");   // paid first, cooked after: takeaway and counter
  const it = get("SELECT * FROM order_items WHERE id = ? AND orderId = ?", itemId, orderId);
  if (!it) throw notFound("Item");
  if (it.status === "draft" || bool(it.voided)) throw conflict("invalid_transition", "Item has not been sent or was voided");
  const cur = RANK[it.status as keyof typeof RANK];
  if (RANK[status] < cur) throw conflict("invalid_transition", `Item is already ${it.status}`);
  if (RANK[status] === cur) return { order: loadOrder(biz.id, orderId)!, created: false };
  run("UPDATE order_items SET status = ?, readyAt = CASE WHEN ? THEN COALESCE(readyAt, ?) END WHERE id = ?", status, status !== "preparing" && bool(it.needsPrep) ? 1 : 0, now, itemId);
  return { order: save(biz, orderId, "item_status", now), created: false };
}

export function billOrder(biz: BizRow, orderId: string, now = Date.now()): Result {
  const o = mustOrder(biz, orderId);
  mustBeOpen(o);
  if (o.status === "billing") return { order: loadOrder(biz.id, orderId)!, created: false };
  if (!get("SELECT 1 FROM order_items WHERE orderId = ? AND voided = 0", orderId)) throw conflict("empty_order", "Order has no items");
  run("UPDATE orders SET status = 'billing' WHERE id = ?", orderId);
  return { order: save(biz, orderId, "billing", now), created: false };
}

export function addPayment(biz: BizRow, staff: StaffRow, orderId: string, b: z.infer<typeof paymentBody>, now = Date.now()): Result {
  const o = mustOrder(biz, orderId);
  const dup = get<{ orderId: string; businessId: string }>("SELECT orderId, businessId FROM payments WHERE id = ?", b.id);
  if (dup) {
    if (dup.businessId !== biz.id || dup.orderId !== orderId) throw conflict("id_conflict", "Payment id already in use");
    return { order: loadOrder(biz.id, orderId)!, created: false };           // replay, even if the order has since been paid
  }
  // A request is confirmed by a payment with its id: by the provider's report, or by hand with the transaction id.
  const ask = get<{ orderId: string }>("SELECT orderId FROM pay_requests WHERE id = ?", b.id);
  if (ask && ask.orderId !== orderId) throw conflict("id_conflict", "Payment id already in use");
  mustBeOpen(o);
  if (!enabledMethods(get("SELECT paymentMethods FROM businesses WHERE id = ?", biz.id)?.paymentMethods).includes(b.method))
    throw conflict("method_disabled", `Payment method ${b.method} is not enabled for this business`);
  sendDrafts(orderId, now);
  const sub = subtotalOf(orderId);
  const total = sub - Math.min(o.discount as number, sub);
  if (total <= 0) throw conflict("empty_order", "Order has no billable items");
  const paid = get<{ p: number }>("SELECT COALESCE(SUM(amount), 0) p FROM payments WHERE orderId = ?", orderId)!.p;
  if (b.method !== "cash" && b.amount > total - paid) throw conflict("overpay", `Amount exceeds the balance of ${total - paid}`);
  run("INSERT INTO payments (id, orderId, businessId, method, amount, reference, staffId, createdAt) VALUES (?,?,?,?,?,?,?,?)",
    b.id, orderId, biz.id, b.method, b.amount, b.reference ?? null, staff.id, now);
  if (ask) run("UPDATE pay_requests SET status = 'done', closedAt = ? WHERE id = ?", now, b.id);
  // Money the provider already reported under this transaction id is now on its bill.
  if (b.reference && b.method !== "cash") run("UPDATE money_in SET status = 'matched', orderId = ? WHERE businessId = ? AND method = ? AND reference = ? AND amount = ? AND status <> 'matched'", orderId, biz.id, b.method, b.reference.toUpperCase(), b.amount);
  if (paid + b.amount < total) {
    const order = save(biz, orderId, "payment", now);
    postSales(biz.id, eatDate(now), now);
    return { order, created: true };
  }
  stopAsking(orderId, now);
  const receiptNo = get<{ n: number }>("UPDATE businesses SET receiptSeq = receiptSeq + 1 WHERE id = ? RETURNING receiptSeq AS n", biz.id)!.n;
  const rate = get<{ r: number }>("SELECT vatRatePercent r FROM businesses WHERE id = ?", biz.id)!.r;
  run("UPDATE orders SET status = 'paid', closedAt = ?, receiptNo = ?, vatRate = ? WHERE id = ?", now, receiptNo, rate, orderId);
  const order = save(biz, orderId, "paid", now);
  postSales(biz.id, eatDate(now), now);                // SPEC §11: the books post in the same transaction
  return { order, created: true };
}

const discountRoles: Role[] = ["cashier", "manager", "owner"];
export function setDiscount(biz: BizRow, staff: StaffRow, orderId: string, b: z.infer<typeof discountBody>, now = Date.now()): Result {
  if (!discountRoles.includes(staff.role)) throw forbidden();
  const o = mustOrder(biz, orderId);
  mustBeOpen(o);
  if (get("SELECT 1 FROM payments WHERE orderId = ?", orderId)) throw conflict("has_payments", "Discounts must be set before any payment is taken");
  const sub = subtotalOf(orderId);
  if (b.amount > sub) throw unprocessable(`Discount exceeds the subtotal of ${sub}`);
  const reason = b.amount ? b.reason ?? null : null;
  if (b.amount === o.discount && reason === o.discountReason) return { order: loadOrder(biz.id, orderId)!, created: false };
  run("UPDATE orders SET discount = ?, discountReason = ? WHERE id = ?", b.amount, reason, orderId);
  return { order: save(biz, orderId, "discount", now), created: false };
}

export function voidOrder(biz: BizRow, orderId: string, reason: string | undefined, now = Date.now()): Result {
  const o = mustOrder(biz, orderId);
  if (o.status === "void") return { order: loadOrder(biz.id, orderId)!, created: false };
  mustBeOpen(o);
  if (get("SELECT 1 FROM payments WHERE orderId = ?", orderId)) throw conflict("has_payments", "Order has payments and cannot be voided");
  stopAsking(orderId, now);
  run("UPDATE orders SET status = 'void', closedAt = ?, voidReason = ? WHERE id = ?", now, reason ?? null, orderId);
  return { order: save(biz, orderId, "voided", now), created: false };
}

// ---------- reads ----------
export function listOrders(biz: BizRow, staff: StaffRow, q: URLSearchParams, parseTime: (s: string, end: boolean) => number): Order[] {
  const where = ["o.businessId = ?"]; const p: (string | number)[] = [biz.id];
  const status = q.get("status");
  if (status) {
    const list = status.split(",");
    if (!list.every((s) => ["open", "billing", "paid", "void"].includes(s))) throw unprocessable("invalid status filter");
    where.push(`o.status IN (${list.map(() => "?").join(",")})`); p.push(...list);
  }
  if (q.get("from")) { where.push("o.createdAt >= ?"); p.push(parseTime(q.get("from")!, false)); }
  if (q.get("to")) { where.push("o.createdAt < ?"); p.push(parseTime(q.get("to")!, true)); }
  const method = q.get("method");
  if (method) {
    if (!PAYMENT_METHODS.includes(method as PaymentMethod)) throw unprocessable("invalid method filter");
    where.push("EXISTS (SELECT 1 FROM payments p WHERE p.orderId = o.id AND p.method = ?)"); p.push(method);
  }
  if (staff.role === "waiter") { where.push("o.staffId = ?"); p.push(staff.id); }
  const limit = Math.min(200, Math.max(1, Number(q.get("limit")) || 50));
  return loadOrders(`${where.join(" AND ")} ORDER BY o.createdAt DESC, o.number DESC LIMIT ?`, ...p, limit);
}

export function receipt(biz: BizRow, orderId: string): Receipt {
  const o = loadOrder(biz.id, orderId);
  if (!o) throw notFound("Order");
  if (o.status !== "paid") throw conflict("not_paid", "Receipt is only available for paid orders");
  const row = get<R>("SELECT vatRate FROM orders WHERE id = ?", orderId)!;
  const table = o.tableId ? get<{ name: string }>("SELECT name FROM dining_tables WHERE id = ?", o.tableId) : undefined;
  const who = get<{ name: string }>("SELECT name FROM staff WHERE id = ?", o.staffId);
  return {
    business: { name: biz.name, tin: opt(biz.tin), vrn: opt(biz.vrn), address: opt(biz.address), phone: opt(biz.phone), receiptFooter: opt(biz.receiptFooter) },
    receiptNo: o.receiptNo!, number: o.number, issuedAt: o.closedAt!, tableName: table?.name, staffName: who?.name ?? "",   // set whenever status is paid
    lines: o.items.filter((i) => !i.voided).map((i) => ({ name: i.name, qty: i.qty, unitPrice: i.unitPrice, lineTotal: i.qty * i.unitPrice })),
    subtotal: o.subtotal, discount: o.discount, discountReason: o.discountReason,
    total: o.total, vat: o.vat, net: o.total - o.vat, vatRatePercent: row.vatRate as number,
    payments: o.payments, change: Math.max(0, o.paid - o.total),
  };
}
