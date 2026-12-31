// Pay Match: mobile money that was asked for, and the provider's word that it arrived. A request is never money: only `payments` rows count, and only addPayment() makes them.
// What a provider reports is kept once per transaction id. It settles a bill by itself only when it carries that request's own number; otherwise a person chooses the bill.
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { payCode } from "../lib/pos/ops.ts";
import { PAYMENT_METHODS, type Business, type MoneyIn, type MoneyView } from "../lib/types.ts";
import { safeEqual, type BizRow, type StaffRow } from "./auth.ts";
import { all, emit, get, run } from "./db.ts";
import { ApiError, bad, conflict, id, money, notFound, optText, text, unprocessable } from "./http.ts";
import { addPayment, loadOrder, type Result } from "./orders.ts";
import { blocked, byCode, inCustomer } from "./platform.ts";
import { eatDayStart } from "./time.ts";
import { enabledMethods, toBusiness } from "./views.ts";
import { sign } from "./webhooks.ts";

type Row = Record<string, unknown>;
export const noticeBody = z.object({
  method: z.enum(PAYMENT_METHODS).refine((m) => m !== "cash", "cash has no provider"), reference: text(60).transform((s) => s.toUpperCase()), amount: money.min(1),
  /** What the customer typed as the account or bill number. */
  account: optText(60), payer: optText(60), paidAt: z.number().int().min(0).max(1e14).nullish().transform((v) => v ?? undefined),
});
export const matchBody = z.object({ orderId: id });
export const dismissBody = z.object({ note: text(200) });

const toMoney = (r: Row): MoneyIn => ({
  id: r.id as string, method: r.method as MoneyIn["method"], reference: r.reference as string, amount: r.amount as number, account: (r.account as string | null) ?? undefined, payer: (r.payer as string | null) ?? undefined,
  at: r.at as number, repeats: r.repeats as number, status: r.status as MoneyIn["status"], orderId: (r.orderId as string | null) ?? undefined, orderNumber: (r.orderNumber as number | null) ?? undefined, note: (r.note as string | null) ?? undefined,
});
/** Tells open screens to look again. Who paid stays out of it: every member of staff and every webhook gets these. */
const tell = (biz: BizRow, moneyId: string, now: number) => emit(biz.id, "money", moneyId, { id: moneyId }, undefined, now);

/** Turns provider confirmations on with a new key, shown once, or off. */
export function setConfirmations(biz: BizRow, on: boolean): { business: Business; secret?: string } {
  const secret = on ? randomBytes(32).toString("base64url") : null;
  run("UPDATE businesses SET payKey = ? WHERE id = ?", secret, biz.id);
  const business = toBusiness(get("SELECT * FROM businesses WHERE id = ?", biz.id)!);
  emit(biz.id, "business", biz.id, business);
  return { business, ...(secret ? { secret } : {}) };
}

export type Outcome = "settled" | "waiting" | "repeat";
/** Runs inside tx(). The same transaction id again only raises its count. */
export function received(biz: BizRow, b: z.infer<typeof noticeBody>, now = Date.now()): { outcome: Outcome; orderNumber?: number } {
  const old = get("SELECT * FROM money_in WHERE businessId = ? AND method = ? AND reference = ?", biz.id, b.method, b.reference);
  if (old) {
    if (old.amount !== b.amount) throw conflict("reference_conflict", "This transaction id was reported before with another amount");
    run("UPDATE money_in SET repeats = repeats + 1 WHERE id = ?", old.id as string);
    tell(biz, old.id as string, now);
    return { outcome: "repeat" };
  }
  const moneyId = randomUUID();
  run("INSERT INTO money_in (id, businessId, method, reference, amount, account, payer, paidAt, at) VALUES (?,?,?,?,?,?,?,?,?)", moneyId, biz.id, b.method, b.reference, b.amount, b.account ?? null, b.payer ?? null, b.paidAt ?? null, now);
  tell(biz, moneyId, now);
  // The cashier may have typed this transaction id already. Then the money is on its bill, once.
  const typed = all<{ orderId: string; amount: number }>("SELECT orderId, amount FROM payments WHERE businessId = ? AND method = ? AND UPPER(TRIM(reference)) = ?", biz.id, b.method, b.reference);
  if (typed.length) {
    if (typed.reduce((n, p) => n + p.amount, 0) !== b.amount) return { outcome: "waiting" };
    run("UPDATE money_in SET status = 'matched', orderId = ? WHERE id = ?", typed[0].orderId, moneyId);
    return { outcome: "settled", orderNumber: loadOrder(biz.id, typed[0].orderId)?.number };
  }
  const code = b.account?.replace(/\D/g, ""), asked = code ? all<{ id: string; orderId: string; staffId: string; amount: number }>("SELECT * FROM pay_requests WHERE businessId = ? AND method = ? AND status = 'pending'", biz.id, b.method).filter((r) => payCode(r.id) === code) : [];
  const r = asked.length === 1 && asked[0].amount === b.amount ? asked[0] : null, o = r && loadOrder(biz.id, r.orderId);
  if (!r || !o || (o.status !== "open" && o.status !== "billing") || o.total - o.paid < b.amount || !allowed(biz, b.method)) return { outcome: "waiting" };
  run("SAVEPOINT settle");
  try {
    const staff = get<StaffRow>("SELECT * FROM staff WHERE id = ?", r.staffId)!;
    const done = addPayment(biz, staff, o.id, { id: r.id, method: b.method, amount: b.amount, reference: b.reference }, now).order;
    run("RELEASE settle");
    return { outcome: "settled", orderNumber: done.number };
  } catch (e) {
    // The provider's report must not be lost over it: a person decides.
    run("ROLLBACK TO settle"); run("RELEASE settle"); console.error("[pay match]", (e as Error).message);
    return { outcome: "waiting" };
  }
}
const allowed = (biz: BizRow, method: MoneyIn["method"]) => enabledMethods(get("SELECT paymentMethods FROM businesses WHERE id = ?", biz.id)?.paymentMethods).includes(method);

/** A signed report from whatever connects the provider: same signature as our own webhooks. Every refusal looks the same. */
export async function fromProvider<X>(req: NextRequest, fn: (biz: BizRow, b: z.infer<typeof noticeBody>) => X): Promise<X> {
  const no = () => new ApiError(401, "unauthorized", "Unknown business or wrong signature");
  if (Number(req.headers.get("content-length")) > 8192) throw new ApiError(413, "invalid", "Body too large");
  const raw = await req.text(), code = req.headers.get("x-delve-business") ?? "", ts = Number(req.headers.get("x-delve-timestamp"));
  if (raw.length > 8192) throw new ApiError(413, "invalid", "Body too large");
  const customer = code && code.length <= 20 ? byCode(code) : undefined;
  if (!customer || !Number.isInteger(ts) || Math.abs(Date.now() - ts) > 10 * 60_000) throw no();
  return inCustomer(customer, () => {
    const biz = get<BizRow>("SELECT * FROM businesses WHERE id = ?", customer.id);
    if (!biz || typeof biz.payKey !== "string" || !safeEqual(sign(biz.payKey, ts, raw), req.headers.get("x-delve-signature") ?? "")) throw no();
    // "Try again later", so the report is not lost while the service is paused.
    if (blocked()) throw new ApiError(503, "suspended", "The DELVE service for this business is paused", { "Retry-After": "3600" });
    let data: unknown; try { data = JSON.parse(raw); } catch { throw bad("Body must be valid JSON"); }
    const b = noticeBody.safeParse(data);
    if (!b.success) throw bad(`${b.error.issues[0].path.join(".") || "body"}: ${b.error.issues[0].message}`);
    return fn(biz, b.data);
  });
}

export function moneyView(biz: BizRow, now = Date.now()): MoneyView {
  const q = "SELECT m.*, o.number AS orderNumber FROM money_in m LEFT JOIN orders o ON o.id = m.orderId WHERE m.businessId = ?", day = eatDayStart(now);
  const asked = get<{ c: number; s: number | null }>("SELECT COUNT(*) c, SUM(amount) s FROM pay_requests WHERE businessId = ? AND status = 'pending'", biz.id)!;
  return {
    waiting: all(`${q} AND m.status = 'waiting' ORDER BY m.at DESC LIMIT 100`, biz.id).map(toMoney), today: all(`${q} AND m.status <> 'waiting' AND m.at >= ? ORDER BY m.at DESC LIMIT 50`, biz.id, day).map(toMoney),
    asked: { count: asked.c, amount: asked.s ?? 0 }, repeats: get<{ s: number | null }>("SELECT SUM(repeats) s FROM money_in WHERE businessId = ? AND at >= ?", biz.id, day)!.s ?? 0,
  };
}
const mine = (biz: BizRow, moneyId: string) => { const m = get("SELECT * FROM money_in WHERE id = ? AND businessId = ?", moneyId, biz.id); if (!m) throw notFound("Payment"); return toMoney(m); };

/** A cashier says which bill this money is for. */
export function matchMoney(biz: BizRow, staff: StaffRow, moneyId: string, orderId: string, now = Date.now()): Result {
  const m = mine(biz, moneyId), o = loadOrder(biz.id, orderId);
  if (!o) throw notFound("Order");
  if (m.status === "matched") { if (m.orderId === orderId) return { order: o, created: false }; throw conflict("money_used", "This payment is already on another bill"); }
  if (get("SELECT 1 FROM payments WHERE businessId = ? AND method = ? AND UPPER(TRIM(reference)) = ?", biz.id, m.method, m.reference)) throw conflict("money_used", "This transaction id is already on a bill, with another amount");
  const asked = o.requests?.filter((r) => r.method === m.method && r.amount === m.amount) ?? [];
  const r = addPayment(biz, staff, orderId, { id: asked[0]?.id ?? m.id, method: m.method, amount: m.amount, reference: m.reference }, now);
  tell(biz, m.id, now);
  return r;
}
/** Money that belongs to no bill here: sent by mistake, or for something else. */
export function dismissMoney(biz: BizRow, staff: StaffRow, moneyId: string, note: string, now = Date.now()) {
  const m = mine(biz, moneyId);
  if (m.status === "matched") throw conflict("money_used", "This payment is already on a bill");
  run("UPDATE money_in SET status = 'dismissed', note = ? WHERE id = ?", `${note} (${staff.name})`, moneyId);
  tell(biz, moneyId, now);
  return moneyView(biz, now);
}

// ---------- asking ----------
export const askBody = z.object({ id, method: z.enum(PAYMENT_METHODS), amount: money.min(1) });
export function askPayment(biz: BizRow, staff: StaffRow, orderId: string, b: z.infer<typeof askBody>, now = Date.now()): Result {
  const o = loadOrder(biz.id, orderId);
  if (!o) throw notFound("Order");
  const old = get("SELECT orderId FROM pay_requests WHERE id = ?", b.id);
  if (old) { if (old.orderId !== orderId) throw conflict("id_conflict", "Request id already in use"); return { order: o, created: false }; }
  if (o.status !== "open" && o.status !== "billing") throw conflict("order_closed", `Order is already ${o.status}`);
  if (b.method === "cash") throw unprocessable("Cash is paid, not asked for");
  if (!allowed(biz, b.method)) throw conflict("method_disabled", `Payment method ${b.method} is not enabled for this business`);
  if (b.amount > o.total - o.paid - (o.requests ?? []).reduce((n, r) => n + r.amount, 0)) throw conflict("overpay", "Amount exceeds what is left to ask for");
  run("INSERT INTO pay_requests (id, orderId, businessId, method, amount, staffId, createdAt) VALUES (?,?,?,?,?,?,?)", b.id, orderId, biz.id, b.method, b.amount, staff.id, now);
  return { order: touch(biz, orderId, "payment_asked", now), created: true };
}
export function cancelRequest(biz: BizRow, orderId: string, requestId: string, now = Date.now()): Result {
  const o = loadOrder(biz.id, orderId);
  if (!o) throw notFound("Order");
  const n = Number(run("UPDATE pay_requests SET status = 'cancelled', closedAt = ? WHERE id = ? AND orderId = ? AND status = 'pending'", now, requestId, orderId).changes);
  return { order: n ? touch(biz, orderId, "payment_cancelled", now) : o, created: false };
}
function touch(biz: BizRow, orderId: string, action: "payment_asked" | "payment_cancelled", now: number) {
  run("UPDATE orders SET updatedAt = ? WHERE id = ?", now, orderId);
  const o = loadOrder(biz.id, orderId)!;
  emit(biz.id, "order", orderId, o, action, now);
  return o;
}
