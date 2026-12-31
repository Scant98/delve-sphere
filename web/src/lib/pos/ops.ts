// The till's commands. Same rules as the Android app (domain/Ops.kt): each one is an HTTP request the server can safely receive twice,
// plus its effect on the order, applied on this device at once and re-applied over every server update until the server has it.
import { vatOf } from "../money.ts";
import type { Business, Delivery, ItemStatus, Order, OrderItem, OrderType, PaymentMethod, Place, Product, Role } from "../types.ts";

export interface OpItem { id: string; productId: string; name: string; unitPrice: number; qty: number; note?: string }
export type DeliveryStep = "waiting" | "out" | "done";
export type Op =
  | { t: "create"; orderId: string; type: OrderType; tableId?: string; customerName?: string; note?: string; staffId: string; at: number; items: OpItem[]; delivery?: Pick<Delivery, "phone" | "area" | "address" | "dueAt" | "lat" | "lng"> & { fee: number; feeId: string; feeProduct: string } }
  | { t: "deliver"; orderId: string; at: number; step?: DeliveryStep; riderId?: string; riderName?: string; customerName?: string; phone?: string; address?: string; place?: Place | null }
  | { t: "add"; orderId: string; items: OpItem[] }
  | { t: "update"; orderId: string; itemId: string; qty?: number; note?: string; voided?: boolean }
  | { t: "send"; orderId: string; at: number; skip: string[] }          // skip = products that do not go to the kitchen
  | { t: "bill"; orderId: string }
  | { t: "pay"; orderId: string; paymentId: string; method: PaymentMethod; amount: number; reference?: string; staffId: string; at: number; skip: string[] }
  | { t: "ask"; orderId: string; requestId: string; method: PaymentMethod; amount: number; staffId: string; at: number }   // mobile money asked for; confirmed by a "pay" with the same id
  | { t: "unask"; orderId: string; requestId: string }
  | { t: "discount"; orderId: string; amount: number; reason?: string }
  | { t: "void"; orderId: string; reason?: string; at: number }
  | { t: "status"; orderId: string; itemId: string; status: ItemStatus; at?: number }
  | { t: "promise"; orderId: string; from: number; to: number; at: number };   // the guest was told this time

/** A command refused on this device, by the same rules the server has. `code` has a text in app-text.json (err_cmd_*). */
export class Rejected extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}

export const FLOW: ItemStatus[] = ["draft", "new", "preparing", "ready", "served"];
const ahead = (a: ItemStatus, b: ItemStatus) => FLOW.indexOf(a) > FLOW.indexOf(b);
export const isClosed = (o: Pick<Order, "status">) => o.status === "paid" || o.status === "void";
export const isManager = (r: Role) => r === "owner" || r === "manager";
export const canPay = (r: Role) => isManager(r) || r === "cashier";
export const active = (o: Order) => o.items.filter((i) => !i.voided);
export const drafts = (o: Order) => o.items.filter((i) => i.status === "draft" && !i.voided);
export const balanceOf = (o: Pick<Order, "total" | "paid">) => Math.max(0, o.total - o.paid);
/** Asked for and not confirmed. It is not paid, but it is not asked for twice either. */
export const askedOf = (o: Pick<Order, "requests">) => (o.requests ?? []).reduce((n, r) => n + r.amount, 0);
/** The number the customer types as the account number. It comes from the request's id, so it also exists without internet. */
export const payCode = (id: string) => String((parseInt(id.replace(/-/g, "").slice(0, 8), 16) % 900_000) + 100_000);
const without = (o: Order, id?: string) => { const l = id ? o.requests?.filter((r) => r.id !== id) : []; return l?.length ? l : undefined; };
export const changeOf = (o: Pick<Order, "total" | "paid">) => Math.max(0, o.paid - o.total);

export function withTotals(o: Order, vatRate: number): Order {
  const subtotal = active(o).reduce((n, i) => n + i.unitPrice * i.qty, 0), discount = Math.min(Math.max(0, o.discount), subtotal), total = subtotal - discount;
  return { ...o, subtotal, discount, total, vat: vatOf(total, vatRate), vatRatePercent: vatRate, paid: o.payments.reduce((n, p) => n + p.amount, 0) };
}
const toDraft = (i: OpItem): OrderItem => ({ ...i, status: "draft", voided: false });
const sendDrafts = (o: Order, at: number, skip: string[]): Order => ({
  ...o, items: o.items.map((i) => (i.status === "draft" && !i.voided ? { ...i, status: skip.includes(i.productId) ? "served" : "new", sentAt: at } : i)),
});

/** What the command does to the order. Applying it twice changes nothing more. Null only when the order is unknown. */
export function applyOp(o: Order | null, op: Op, vatRate: number): Order | null {
  if (op.t === "create" && op.delivery) {
    // The fee is a line of the order, like on the server. Its product carries the business's id and never goes to the kitchen.
    const { fee, feeId, feeProduct, ...to } = op.delivery, line: OpItem = { id: feeId, productId: feeProduct, name: `Delivery: ${to.area}`, unitPrice: fee, qty: 1 };
    return o ?? { ...applyOp(null, { ...op, delivery: undefined, items: fee ? [...op.items, line] : op.items }, vatRate)!, delivery: to };
  }
  if (op.t === "create") return o ?? withTotals({
    id: op.orderId, number: 0, type: op.type, tableId: op.tableId, staffId: op.staffId, customerName: op.customerName, note: op.note, status: "open",
    items: op.items.map(toDraft), payments: [], subtotal: 0, discount: 0, total: 0, vat: 0, paid: 0, createdAt: op.at, updatedAt: op.at,
  }, vatRate);
  if (!o) return null;
  switch (op.t) {
    case "add": {
      const fresh = op.items.filter((n) => !o.items.some((i) => i.id === n.id));
      return isClosed(o) || !fresh.length ? o : withTotals({ ...o, items: [...o.items, ...fresh.map(toDraft)], status: "open" }, vatRate);
    }
    case "update":
      return withTotals({ ...o, items: o.items.map((i) => (i.id !== op.itemId || i.status === "served" ? i
        : { ...i, qty: op.qty ?? i.qty, note: op.note === undefined ? i.note : op.note || undefined, voided: op.voided ?? i.voided })) }, vatRate);
    case "send": return isClosed(o) ? o : sendDrafts(o, op.at, op.skip);
    case "bill": return o.status === "open" ? { ...o, status: "billing" } : o;
    case "pay": {
      if (isClosed(o) || o.payments.some((p) => p.id === op.paymentId)) return o;
      const n = withTotals({ ...sendDrafts(o, op.at, op.skip), payments: [...o.payments, { id: op.paymentId, method: op.method, amount: op.amount, reference: op.reference, staffId: op.staffId, createdAt: op.at }], requests: without(o, op.paymentId) }, vatRate);
      return n.total > 0 && n.paid >= n.total ? { ...n, status: "paid", closedAt: op.at, requests: undefined } : n;
    }
    case "ask": return isClosed(o) || o.requests?.some((r) => r.id === op.requestId) || o.payments.some((p) => p.id === op.requestId) ? o
      : { ...o, requests: [...(o.requests ?? []), { id: op.requestId, method: op.method, amount: op.amount, staffId: op.staffId, createdAt: op.at }] };
    case "unask": return o.requests?.some((r) => r.id === op.requestId) ? { ...o, requests: without(o, op.requestId) } : o;
    case "discount": return isClosed(o) || o.payments.length ? o : withTotals({ ...o, discount: op.amount, discountReason: op.amount > 0 ? op.reason : undefined }, vatRate);
    case "void": return isClosed(o) || o.payments.length ? o : { ...o, status: "void", voidReason: op.reason, closedAt: op.at, requests: undefined };
    case "deliver": {
      if (o.status === "void" || !o.delivery) return o;
      const d = { ...o.delivery, ...(op.phone ? { phone: op.phone } : {}), ...(op.address !== undefined ? { address: op.address || undefined } : {}), ...(op.riderId ? { riderId: op.riderId, riderName: op.riderName } : {}), ...(op.place !== undefined ? { lat: op.place?.lat, lng: op.place?.lng } : {}) };
      if (op.step === "waiting") { delete d.outAt; delete d.doneAt; }
      if (op.step === "out") { d.outAt ??= op.at; delete d.doneAt; }
      if (op.step === "done") d.doneAt ??= op.at;
      return { ...o, customerName: op.customerName || o.customerName, delivery: d, items: op.step === "out" ? o.items.map((i) => (i.voided ? i : { ...i, status: "served" as const })) : o.items };
    }
    case "promise": return o.status === "void" || (o.promise?.from === op.from && o.promise.to === op.to) ? o : { ...o, promise: { from: op.from, to: op.to, at: op.at, times: (o.promise?.times ?? 0) + 1 } };
    case "status": return { ...o, items: o.items.map((i) => (i.id === op.itemId && !i.voided && ahead(op.status, i.status) ? { ...i, status: op.status, ...(op.at && op.status !== "preparing" && !i.readyAt ? { readyAt: op.at } : {}) } : i)) };
  }
}

/** `settled`: on a repeat, "already done" from the server means our first try arrived and only its answer was lost. */
export function requestOf(op: Op): { method: "POST" | "PATCH"; path: string; body: unknown; settled: boolean } {
  const at = `/orders/${op.orderId}`, items = (l: OpItem[]) => l.map(({ id, productId, qty, note, unitPrice }) => ({ id, productId, qty, note, unitPrice }));
  const post = (path: string, body: unknown, settled = false) => ({ method: "POST" as const, path, body, settled });
  switch (op.t) {
    case "create": return post("/orders", { id: op.orderId, type: op.type, tableId: op.tableId, customerName: op.customerName, note: op.note, items: items(op.items), ...(op.delivery ? { delivery: { phone: op.delivery.phone, area: op.delivery.area, address: op.delivery.address, dueAt: op.delivery.dueAt, fee: op.delivery.fee, feeId: op.delivery.feeId, ...(op.delivery.lat !== undefined ? { place: { lat: op.delivery.lat, lng: op.delivery.lng } } : {}) } } : {}) });
    case "deliver": return { method: "PATCH", path: `${at}/delivery`, body: { step: op.step, riderId: op.riderId, customerName: op.customerName, phone: op.phone, address: op.address, place: op.place }, settled: true };
    case "add": return post(`${at}/items`, { items: items(op.items) });
    case "update": return { method: "PATCH", path: `${at}/items/${op.itemId}`, body: { qty: op.qty, note: op.note, voided: op.voided }, settled: false };
    case "send": return post(`${at}/send`, {}, true);
    case "bill": return post(`${at}/bill`, {}, true);
    case "pay": return post(`${at}/payments`, { id: op.paymentId, method: op.method, amount: op.amount, reference: op.reference });
    case "ask": return post(`${at}/requests`, { id: op.requestId, method: op.method, amount: op.amount });
    case "unask": return post(`${at}/requests/${op.requestId}/cancel`, {}, true);
    case "discount": return post(`${at}/discount`, { amount: op.amount, reason: op.reason });
    case "void": return post(`${at}/void`, { reason: op.reason }, true);
    case "promise": return post(`${at}/promise`, { from: op.from, to: op.to });
    case "status": return post(`${at}/items/${op.itemId}/status`, { status: op.status }, true);
  }
}

/** Throws `Rejected` when this person may not do this to this order now. */
export function check(op: Op, o: Order | null, role: Role, b: Business) {
  const no = (code: string): never => { throw new Rejected(code); };
  if (role === "accountant") no("forbidden");
  if ("items" in op && op.items.length > MAX_LINES) no("too_many");
  if (op.t === "create") {
    if (role === "kitchen") no("forbidden");
    if (op.type === "dine_in" && !op.tableId) no("invalid");
    if (op.delivery) {
      if (!canPay(role)) no("forbidden");
      if (!op.customerName || !op.delivery.phone || op.type !== "takeaway") no("invalid");
      if (b.delivery?.areas.find((a) => a.name === op.delivery!.area)?.fee !== op.delivery.fee) no("price_changed");
    }
    return;
  }
  if (!o) return no("not_found");
  const item = "itemId" in op ? o.items.find((i) => i.id === op.itemId) : undefined;
  if ("itemId" in op && !item) no("not_found");
  if (op.t === "status") {
    if (o.status === "void") no("order_closed");
    if (op.status === "served" ? role === "kitchen" : role !== "kitchen" && !isManager(role)) no("forbidden");
    if (item!.status === "draft" || !ahead(op.status, item!.status)) no("invalid");
    return;
  }
  if (role === "kitchen") no("forbidden");
  if (op.t === "deliver") {
    if (!canPay(role)) no("forbidden");
    if (o.status === "void") no("order_closed");
    if (!o.delivery) no("not_delivery");
    if (op.riderId && op.riderId !== o.delivery!.riderId && !b.delivery?.riders.some((r) => r.id === op.riderId)) no("invalid");
    if (op.step === "out" && !(op.riderId ?? o.delivery!.riderId)) no("invalid");
    if (op.step === "out" && drafts(o).length) no("unsent_items");
    if (op.step === "done" && !o.delivery!.outAt) no("invalid");
    return;
  }
  if (op.t === "promise") {
    if (o.status === "void") no("order_closed");
    if (!o.items.some((i) => !i.voided && i.sentAt)) no("nothing_to_send");
    if (!(op.to > op.from)) no("invalid");
    return;
  }
  if (isClosed(o)) no("order_closed");
  if (op.t === "update") {
    if (op.qty !== undefined && op.qty < 1) no("invalid");
    if (item!.status === "served" || (item!.status !== "draft" && !isManager(role))) no("forbidden");
    if (o.payments.length && applyOp(o, op, 0)!.total < o.paid) no("has_payments");
  }
  if (op.t === "send" && !drafts(o).length) no("nothing_to_send");
  if (op.t === "pay") {
    if (!canPay(role)) no("forbidden");
    if (o.total <= 0) no("empty_order");
    if (!Number.isInteger(op.amount) || op.amount <= 0) no("invalid");
    if (op.method !== "cash" && op.amount > balanceOf(o)) no("overpay");
    if (b.paymentMethods.length && !b.paymentMethods.includes(op.method)) no("method_disabled");
  }
  if (op.t === "ask" || op.t === "unask") {
    if (!canPay(role)) no("forbidden");
    if (op.t === "unask") { if (!o.requests?.some((r) => r.id === op.requestId)) no("not_found"); return; }
    if (op.method === "cash" || !Number.isInteger(op.amount) || op.amount <= 0) no("invalid");
    if (op.amount > balanceOf(o) - askedOf(o)) no("overpay");
    if (b.paymentMethods.length && !b.paymentMethods.includes(op.method)) no("method_disabled");
  }
  if (op.t === "discount") {
    if (!canPay(role)) no("forbidden");
    if (o.payments.length) no("has_payments");
    if (!Number.isInteger(op.amount) || op.amount < 0 || op.amount > o.subtotal) no("invalid");
  }
  if (op.t === "void") {
    if (!isManager(role)) no("forbidden");
    if (o.payments.length) no("has_payments");
  }
}

/** Kitchen items to show. Someone who paid first still gets their food; a paid order that is ready leaves the board after 15 minutes. */
export const onBoard = (o: Order, now: number) => o.status === "void" ? [] : o.items.filter((i) => !i.voided && (i.status === "new" || i.status === "preparing" || (i.status === "ready" && (o.status !== "paid" || now - o.updatedAt < 15 * 60_000))));

/** A line not sent to the server yet: product, quantity, note. */
export interface CartLine { key: string; productId: string; qty: number; note?: string }
export const MAX_QTY = 999, MAX_LINES = 100;
export const cart = {
  add(l: CartLine[], productId: string, key: string): CartLine[] {
    const i = l.findIndex((x) => x.productId === productId && !x.note);
    return i < 0 ? [...l, { key, productId, qty: 1 }] : l.map((x, j) => (j === i ? { ...x, qty: Math.min(MAX_QTY, x.qty + 1) } : x));
  },
  qty: (l: CartLine[], key: string, qty: number) => (qty < 1 ? l.filter((x) => x.key !== key) : l.map((x) => (x.key === key ? { ...x, qty: Math.min(MAX_QTY, qty) } : x))),
  note: (l: CartLine[], key: string, note: string) => l.map((x) => (x.key === key ? { ...x, note: note.trim() || undefined } : x)),
  /** Priced from today's menu. A product that left the menu drops out. */
  lines: (l: CartLine[], products: Product[]): OrderItem[] => l.flatMap((x) => {
    const p = products.find((y) => y.id === x.productId);
    return p ? [{ id: x.key, productId: p.id, name: p.name, unitPrice: p.price, qty: x.qty, note: x.note, status: "draft" as const, voided: false }] : [];
  }),
};
