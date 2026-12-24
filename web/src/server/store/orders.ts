import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isPaidStage, normalPhone, orderSteps, PAY_METHODS, statusLabel, type Fulfilment, type Order, type OrderEvent, type OrderItem, type OrderPayment, type OrderStatus, type OrderSummary, type PayMethod, type StoreCustomer, type Tracking } from "../../lib/store.ts";
import { ApiError, conflict, money, notFound, unprocessable } from "../http.ts";
import { eatDate } from "../time.ts";
import { product, settings } from "./catalog.ts";
import { countTry, email, ipKey, limit } from "./customers.ts";
import { all, get, run, tx } from "./db.ts";
import { mailClaimed, mailPaidOnline, mailPlaced, mailStatus } from "./email.ts";
import { onlineReady, submitOrder, transactionStatus } from "./pesapal.ts";

interface OrderRow { invoice: string; customerId: string; status: OrderStatus; fulfilment: Fulfilment; deliveryFee: number | null; vatPercent: number; name: string; phone: string; email: string; city: string; address: string; note: string; courier: string; courierRef: string; eta: string; createdAt: number }
type PaymentRow = OrderPayment & { invoice: string; trackingId: string | null; redirectUrl: string | null };

const lines = z.array(z.object({ id: z.string().min(1).max(120), qty: z.number().int().min(1).max(9999) })).min(1, "your cart is empty").max(100);
export const cartBody = z.object({ items: z.array(z.object({ id: z.string().max(120), qty: z.number().int().min(1).max(9999) })).max(100) });
/** Current names, prices and stock for what the browser has in its cart. Products that are gone are left out. */
export const priceCart = (b: z.infer<typeof cartBody>) => ({
  items: b.items.flatMap(({ id, qty }) => { const p = product(id); return p ? [{ product: p, qty }] : []; }),
  deliveryFee: settings().deliveryFee, vatPercent: settings().vatPercent, pickupAddress: settings().pickupAddress,
});

export const orderBody = z.object({
  items: lines, fulfilment: z.enum(["delivery", "pickup"]), name: z.string().trim().min(2).max(120), phone: z.string().trim().max(30), city: z.string().trim().max(80), address: z.string().trim().max(300),
  note: z.string().trim().max(1000).default(""),
  /** For updates about this order. Left out: the address on the account. */
  email: email.optional(),
  /** The total the customer saw. Null when some prices were still to be confirmed. */
  expectedTotal: money.nullable(),
});
const event = (invoice: string, status: OrderStatus | null, note = "") => run("INSERT INTO order_events(invoice,at,status,note) VALUES(?,?,?,?)", invoice, Date.now(), status, note);
const setStatus = (invoice: string, status: OrderStatus, note = "") => { run("UPDATE orders SET status=?,updatedAt=? WHERE invoice=?", status, Date.now(), invoice); event(invoice, status, note); };

export function placeOrder(customer: StoreCustomer, b: z.infer<typeof orderBody>): Order {
  const phone = normalPhone(b.phone);
  if (!phone) throw unprocessable("Enter a phone number like 0746 822 307");
  if (b.fulfilment === "delivery" && (!b.city || !b.address)) throw unprocessable("Tell us the town and address to deliver to");
  const tries = `store-order:${customer.id}`;   // each order can send email, so no flood
  limit([tries, 20]);
  const qty = new Map<string, number>();
  for (const i of b.items) qty.set(i.id, (qty.get(i.id) ?? 0) + i.qty);
  return tx(() => {
    const s = settings();
    const items = [...qty].map(([id, n]) => {
      const p = product(id);
      if (!p) throw conflict("gone", "A product in your cart is no longer sold. Refresh the cart.");
      if (p.stockLeft !== null && p.stockLeft < n) throw conflict("stock", p.stockLeft ? `Only ${p.stockLeft} of ${p.model} left` : `${p.model} is out of stock`);
      return { p, n };
    });
    const fee = b.fulfilment === "pickup" ? 0 : s.deliveryFee;
    const total = fee !== null && items.every((i) => i.p.price !== null) ? items.reduce((t, i) => t + i.p.price! * i.n, fee) : null;
    if (total !== b.expectedTotal) throw conflict("price_changed", "Prices changed since you opened the cart. Check the new total and order again.");
    // We only ask for money when every price is known and the goods are counted as in stock.
    const status: OrderStatus = total !== null && items.every((i) => i.p.stockLeft !== null) ? "awaiting_payment" : "review";
    const year = eatDate(Date.now()).slice(0, 4), key = `invoice:${year}`;
    run("INSERT INTO settings VALUES(?,'1') ON CONFLICT(key) DO UPDATE SET value=CAST(value AS INTEGER)+1", key);
    const invoice = `DLV-${year}-${get<{ value: string }>("SELECT value FROM settings WHERE key=?", key)!.value.padStart(5, "0")}`;
    const now = Date.now();
    run("INSERT INTO orders(invoice,customerId,status,fulfilment,deliveryFee,vatPercent,name,phone,email,city,address,note,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      invoice, customer.id, status, b.fulfilment, fee, s.vatPercent, b.name, phone, b.email ?? customer.email, b.city, b.address, b.note, now, now);
    items.forEach(({ p, n }, i) => {
      if (p.stockLeft !== null) run("UPDATE products SET stock=stock-? WHERE id=?", n, p.id);
      run("INSERT INTO order_items VALUES(?,?,?,?,?,?,?,?)", invoice, i, p.id, p.model, p.brand, n, p.price, p.stockLeft === null ? 0 : n);
    });
    event(invoice, status, status === "review" ? "Order received. We are confirming the price and stock." : "Order received.");
    const o = order(invoice);
    mailPlaced(o); countTry(tries);
    return o;
  });
}

// ---------- reads ----------
const row = (invoice: string) => { const o = get<OrderRow>("SELECT * FROM orders WHERE invoice=?", invoice); if (!o) throw notFound("Order"); return o; };
const paidOf = (invoice: string) => get<{ n: number }>("SELECT COALESCE(SUM(amount),0) n FROM payments WHERE invoice=? AND status='confirmed'", invoice)!.n;
const events = (invoice: string) => all<OrderEvent>("SELECT at,status,note FROM order_events WHERE invoice=? ORDER BY seq", invoice);
const totals = (items: { qty: number; unitPrice: number | null }[], fee: number | null) => {
  const subtotal = items.every((i) => i.unitPrice !== null) ? items.reduce((t, i) => t + i.qty * i.unitPrice!, 0) : null;
  return { subtotal, total: subtotal === null || fee === null ? null : subtotal + fee };
};
export function order(invoice: string): Order {
  const { customerId: _owner, ...o } = row(invoice);
  void _owner;
  const items = all<Omit<OrderItem, "picture">>("SELECT productId,model,brand,qty,unitPrice FROM order_items WHERE invoice=? ORDER BY line", invoice);
  return { ...o, ...totals(items, o.deliveryFee), paid: paidOf(invoice), items: items.map((i) => ({ ...i, picture: product(i.productId)?.pictures[0] ?? null })), events: events(invoice),
    payments: all<OrderPayment>("SELECT id,method,amount,reference,status,at FROM payments WHERE invoice=? ORDER BY at", invoice) };
}
/** Someone else's invoice looks exactly like one that does not exist. */
export function ownOrder(customer: StoreCustomer, invoice: string) {
  if (row(invoice).customerId !== customer.id) throw notFound("Order");
  return order(invoice);
}
export function orderList(customerId?: string): (OrderSummary & { name: string; phone: string; claimed: boolean })[] {
  const rows = customerId ? all<OrderRow>("SELECT * FROM orders WHERE customerId=? ORDER BY createdAt DESC,invoice DESC", customerId) : all<OrderRow>("SELECT * FROM orders ORDER BY createdAt DESC,invoice DESC LIMIT 1000");
  return rows.map((o) => {
    const items = all<{ model: string; qty: number; unitPrice: number | null }>("SELECT model,qty,unitPrice FROM order_items WHERE invoice=? ORDER BY line", o.invoice);
    return { invoice: o.invoice, status: o.status, fulfilment: o.fulfilment, total: totals(items, o.deliveryFee).total, paid: paidOf(o.invoice), createdAt: o.createdAt, itemCount: items.length, firstItem: items[0].model,
      name: o.name, phone: o.phone, claimed: !!get("SELECT 1 FROM payments WHERE invoice=? AND status='claimed'", o.invoice) };
  });
}
export const trackBody = z.object({ invoice: z.string().trim().toUpperCase().min(1).max(30), phone: z.string().trim().min(1).max(30) });
/** Without signing in: the invoice number plus the phone on the order. Shows progress only, no address, names or money. */
export function track(req: Request, b: z.infer<typeof trackBody>): Tracking {
  const key = `store-track:${b.invoice}`, ip = ipKey(req, "track");
  limit([key, 10], [ip, 40]);
  const o = get<OrderRow>("SELECT * FROM orders WHERE invoice=?", b.invoice);
  if (!o || o.phone !== normalPhone(b.phone)) { countTry(key, ip); throw new ApiError(404, "not_found", "No order matches this invoice number and phone. Check both and try again."); }
  return { invoice: o.invoice, status: o.status, fulfilment: o.fulfilment, city: o.city, courier: o.courier, courierRef: o.courierRef, eta: o.eta,
    items: all("SELECT model,brand,qty FROM order_items WHERE invoice=? ORDER BY line", o.invoice), events: events(o.invoice).filter((e) => e.status) };
}

// ---------- changes ----------
/** A status change the customer hears about by email. */
function announce(invoice: string, status: OrderStatus, note: string) { setStatus(invoice, status, note); mailStatus(order(invoice), note); }
function cancel(invoice: string, note: string) {
  for (const i of all<{ productId: string; reserved: number }>("SELECT productId,reserved FROM order_items WHERE invoice=? AND reserved>0", invoice))
    run("UPDATE products SET stock=stock+? WHERE id=? AND stock IS NOT NULL", i.reserved, i.productId);
  run("UPDATE order_items SET reserved=0 WHERE invoice=?", invoice);
  setStatus(invoice, "cancelled", note);
}
export function cancelOwn(customer: StoreCustomer, invoice: string) {
  return tx(() => {
    const o = ownOrder(customer, invoice);
    if (!["review", "awaiting_payment"].includes(o.status) || o.paid) throw conflict("too_late", "This order is already paid. Contact us to change it.");
    cancel(invoice, "Cancelled by the customer.");
    return order(invoice);
  });
}
/** Moves the order to "paid" once confirmed payments cover the total. The only way an order becomes paid. */
function settle(invoice: string, online = false) {
  const o = order(invoice);
  if (o.status !== "awaiting_payment" || o.total === null || o.paid < o.total) return;
  announce(invoice, "paid", "Payment received. Thank you.");
  if (online) mailPaidOnline(order(invoice));
}
function payable(o: Order) {
  if (o.status !== "awaiting_payment" || o.total === null) throw conflict("not_payable", o.status === "review" ? "We are still confirming this order. You can pay as soon as it is confirmed." : "This order does not need a payment.");
  return o.total - o.paid;
}
export const claimBody = z.object({ method: z.enum(["bank", "mobile", "cash", "card"]), reference: z.string().trim().min(3, "enter the reference on your receipt or message").max(80) });
export function claimPayment(customer: StoreCustomer, invoice: string, b: z.infer<typeof claimBody>) {
  return tx(() => {
    const amount = payable(ownOrder(customer, invoice));
    if (get("SELECT 1 FROM payments WHERE invoice=? AND status='claimed'", invoice)) throw conflict("already_sent", "We already have your payment details and are checking them.");
    run("INSERT INTO payments(id,invoice,method,amount,reference,status,at) VALUES(?,?,?,?,?,'claimed',?)", randomUUID(), invoice, b.method, amount, b.reference, Date.now());
    const o = order(invoice);
    mailClaimed(o, { ...b, amount });
    return o;
  });
}

// ---------- online payments ----------
/** Ask Pesapal what happened to one payment and record it. Safe to repeat. */
async function refresh(p: PaymentRow) {
  if (!p.trackingId) return;
  const s = await transactionStatus(p.trackingId);
  if (s.merchant_reference !== p.id) throw new Error(`Pesapal answered for another payment (${p.id})`);
  tx(() => {
    const now = get<PaymentRow>("SELECT * FROM payments WHERE id=?", p.id)!;
    if (s.status_code === 1 && now.status !== "confirmed") {
      const amount = Math.floor(s.amount);
      if (s.currency !== "TZS" || !(amount > 0)) throw new Error(`Pesapal payment ${p.id} came in ${s.currency}, expected TZS`);
      run("UPDATE payments SET status='confirmed',amount=?,reference=?,at=? WHERE id=?", amount, [s.payment_method, s.confirmation_code].filter(Boolean).join(" "), Date.now(), p.id);
      settle(p.invoice, true);
    } else if (s.status_code === 2 && now.status === "pending") run("UPDATE payments SET status='failed',reference=? WHERE id=?", String(s.description ?? "").slice(0, 200), p.id);
    else if (s.status_code === 3 && now.status !== "reversed") {
      run("UPDATE payments SET status='reversed' WHERE id=?", p.id);
      const o = order(p.invoice);
      if (o.status === "paid" && o.paid < (o.total ?? 0)) announce(p.invoice, "awaiting_payment", "The payment was reversed. Please pay again or contact us.");
    }
  });
}
export async function refreshPayments(invoice: string) {
  if (!onlineReady()) return;
  for (const p of all<PaymentRow>("SELECT * FROM payments WHERE invoice=? AND method='online' AND status='pending' AND trackingId IS NOT NULL", invoice))
    await refresh(p).catch((e) => console.error("[store] payment check failed:", (e as Error).message));
}
export async function notified(trackingId: string) {
  const p = get<PaymentRow>("SELECT * FROM payments WHERE trackingId=?", trackingId);
  if (p) await refresh(p);
  return !!p;
}
export async function payOnline(customer: StoreCustomer, invoice: string) {
  if (!onlineReady()) throw unprocessable("Online payment is not available yet. Use one of the other ways to pay.");
  payable(ownOrder(customer, invoice));
  await refreshPayments(invoice);   // an earlier attempt may have gone through or failed
  // One open payment per balance: a double click or a second tab gets the same Pesapal page, so nobody pays twice.
  const p = tx(() => {
    const amount = payable(ownOrder(customer, invoice));
    const open = get<PaymentRow>("SELECT * FROM payments WHERE invoice=? AND method='online' AND status='pending' AND amount=? ORDER BY at DESC LIMIT 1", invoice, amount);
    if (open) return open;
    const id = randomUUID();
    run("INSERT INTO payments(id,invoice,method,amount,reference,status,at) VALUES(?,?,'online',?,'','pending',?)", id, invoice, amount, Date.now());
    return get<PaymentRow>("SELECT * FROM payments WHERE id=?", id)!;
  });
  if (p.redirectUrl) return p.redirectUrl;
  try {
    const r = await submitOrder({ id: p.id, amount: p.amount, invoice, name: customer.name, phone: customer.phone, email: customer.email });
    run("UPDATE payments SET trackingId=?,redirectUrl=? WHERE id=?", r.trackingId, r.redirectUrl, p.id);
    return r.redirectUrl;
  } catch (e) {
    console.error("[store] online payment failed to start:", (e as Error).message);
    throw new ApiError(502, "payment_unavailable", "The payment page could not be opened. Try again, or use another way to pay.");
  }
}

// ---------- admin ----------
const statuses = ["preparing", "shipped", "out_for_delivery", "ready", "delivered", "cancelled"] as const;
export const adminOrderPatch = z.object({
  prices: z.array(z.number().int().min(1).max(1_000_000_000)).max(100).optional(), deliveryFee: money.optional(),
  confirm: z.boolean().optional(), status: z.enum(statuses).optional(), note: z.string().trim().max(500).default(""),
  courier: z.string().trim().max(80).optional(), courierRef: z.string().trim().max(80).optional(), eta: z.string().trim().max(60).optional(),
}).strict();
export function updateOrder(invoice: string, b: z.infer<typeof adminOrderPatch>) {
  return tx(() => {
    const o = order(invoice);
    if (b.prices || b.deliveryFee !== undefined) {
      if (!["review", "awaiting_payment"].includes(o.status) || o.paid)
        throw conflict("locked", "A payment was already received, so the prices on this invoice can no longer change.");
      if (b.prices) {
        if (b.prices.length !== o.items.length) throw unprocessable("Give a price for every line");
        b.prices.forEach((p, i) => run("UPDATE order_items SET unitPrice=? WHERE invoice=? AND line=?", p, invoice, i));
      }
      if (b.deliveryFee !== undefined) run("UPDATE orders SET deliveryFee=? WHERE invoice=?", o.fulfilment === "pickup" ? 0 : b.deliveryFee, invoice);
    }
    for (const k of ["courier", "courierRef", "eta"] as const) if (b[k] !== undefined) run(`UPDATE orders SET ${k}=? WHERE invoice=?`, b[k], invoice);
    if (b.confirm) {
      if (o.status !== "review") throw conflict("not_review", "This order is already confirmed");
      if (order(invoice).total === null) throw unprocessable("Enter every price and the delivery cost before confirming");
      announce(invoice, "awaiting_payment", b.note || "Confirmed. You can pay now.");
    } else if (b.status) {
      if (o.status === "cancelled") throw conflict("cancelled", "This order was cancelled");
      if (b.status === "cancelled") { cancel(invoice, b.note); mailStatus(order(invoice), b.note); }
      else {
        if (!isPaidStage(o.status)) throw conflict("unpaid", "Record the payment first. The order moves on once it is fully paid.");
        if (!orderSteps(o.fulfilment).includes(b.status)) throw unprocessable(`"${statusLabel(b.status, o.fulfilment)}" does not apply to this order`);
        if (b.status === o.status) event(invoice, b.status, b.note); else announce(invoice, b.status, b.note);
      }
    } else if (b.note) event(invoice, isPaidStage(o.status) ? o.status : null, b.note);
    run("UPDATE orders SET updatedAt=? WHERE invoice=?", Date.now(), invoice);
    return order(invoice);
  });
}
const manual = Object.keys(PAY_METHODS).filter((m) => m !== "online") as [PayMethod, ...PayMethod[]];
export const recordBody = z.object({ method: z.enum(manual), amount: z.number().int().min(1).max(1_000_000_000), reference: z.string().trim().max(80).default("") });
export function recordPayment(invoice: string, b: z.infer<typeof recordBody>) {
  return tx(() => {
    const o = order(invoice), due = payable(o);
    if (b.amount > due) throw unprocessable("That is more than the balance on this invoice");
    run("INSERT INTO payments(id,invoice,method,amount,reference,status,at) VALUES(?,?,?,?,?,'confirmed',?)", randomUUID(), invoice, b.method, b.amount, b.reference, Date.now());
    settle(invoice);
    return order(invoice);
  });
}
export const decideBody = z.object({ accept: z.boolean(), amount: z.number().int().min(1).max(1_000_000_000).optional() });
/** The customer said they paid: staff check the bank or phone and accept or reject it. */
export function decidePayment(id: string, b: z.infer<typeof decideBody>) {
  return tx(() => {
    const p = get<PaymentRow>("SELECT * FROM payments WHERE id=?", id);
    if (!p) throw notFound("Payment");
    if (p.status !== "claimed") throw conflict("decided", "This payment was already checked");
    if (b.accept) {
      const due = payable(order(p.invoice)), amount = b.amount ?? p.amount;
      if (amount > due) throw unprocessable("That is more than the balance on this invoice");
      run("UPDATE payments SET status='confirmed',amount=?,at=? WHERE id=?", amount, Date.now(), id);
      settle(p.invoice);
    } else run("UPDATE payments SET status='rejected' WHERE id=?", id);
    return order(p.invoice);
  });
}
