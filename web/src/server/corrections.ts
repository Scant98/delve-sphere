// Sales correction (SPEC §14): the owner puts right how a paid bill was paid, or cancels a sale that never happened.
// The report and the books are added up from the bills, so the bill itself is corrected, on its own day, and what it said before is kept.
// Call the write functions inside tx().
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { netPayments } from "../lib/pay-methods.ts";
import type { Correction, CorrectionsDay, Order } from "../lib/types.ts";
import { safeEqual, sha256, type Auth, type BizRow, type StaffRow } from "./auth.ts";
import { booksRow, isClosed, monthOf, syncSalesDay } from "./books/ledger.ts";
import { vatDeclared } from "./books/tax.ts";
import { all, emit, get, run } from "./db.ts";
import { ApiError, conflict, id, notFound, optText, text, unprocessable } from "./http.ts";
import { loadOrder, loadOrders } from "./orders.ts";
import { parseTime, summary } from "./reports.ts";
import { eatDate } from "./time.ts";
import { readMethods } from "./views.ts";

// ---------- the PIN, asked again ----------
export const OPEN_MS = 20 * 60_000;
type Keys = Record<string, { key: string; until: number }>;
const keys = (now: number): Keys => Object.fromEntries(Object.entries(JSON.parse(
  get<{ value: string }>("SELECT value FROM meta WHERE key = 'correctionKeys'")?.value ?? "{}") as Keys).filter(([, k]) => k.until > now));

/** After the PIN: a key for this sign-in only. The page keeps it in memory, so leaving the page locks it again. */
export function unlock(a: Auth, now = Date.now()) {
  const key = randomBytes(24).toString("base64url");
  run("INSERT INTO meta (key, value) VALUES ('correctionKeys', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    JSON.stringify({ ...keys(now), [a.tokenHash]: { key: sha256(key), until: now + OPEN_MS } }));
  return { key, ms: OPEN_MS };
}
export function mustBeUnlocked(a: Auth & { req: Request }, now = Date.now()) {
  const k = keys(now)[a.tokenHash], given = a.req.headers.get("x-delve-unlock");
  if (!k || !given || !safeEqual(sha256(given), k.key)) throw new ApiError(403, "locked", "Enter your PIN to open sales correction.");
}

// ---------- reading ----------
const LOG = "correction:";
const log = (where = "", ...p: string[]): Correction[] =>
  all<{ value: string }>(`SELECT value FROM meta WHERE key LIKE '${LOG}%' ${where} ORDER BY key DESC LIMIT 200`, ...p).map((r) => JSON.parse(r.value) as Correction);

export function correctionsDay(biz: BizRow, day: string, now = Date.now()): CorrectionsDay {
  const from = parseTime(day, false), s = summary(biz, new URLSearchParams({ from: day }), now);
  const orders = loadOrders("o.businessId = ? AND o.status = 'paid' AND o.closedAt >= ? AND o.closedAt < ? ORDER BY o.closedAt DESC, o.number DESC", biz.id, from, parseTime(day, true));
  return { day, orders, gross: s.gross, byMethod: s.byMethod, unfinished: s.unfinished, log: log() };
}

// ---------- correcting ----------
const common = { /** The correction's own id: sending it twice corrects once. */ id, reason: text(200), /** The bill's `updatedAt` as the owner saw it. */ seen: z.number().int() };
export const cancelBody = z.object(common);
export const paymentsBody = z.object({
  ...common,
  payments: z.array(z.object({ id: id.optional(), method: z.string().min(1).max(40), amount: z.number().int().min(1).max(1_000_000_000), reference: optText(100) })).min(1).max(10),
});
interface Sale { order: Order; days: Set<string>; day: string }

function sale(biz: BizRow, orderId: string, seen: number): Sale {
  const order = loadOrder(biz.id, orderId);
  if (!order) throw notFound("Order");
  if (order.status !== "paid") throw conflict("not_paid", `Bill #${order.number} is not a paid bill`);
  if (order.updatedAt !== seen) throw conflict("changed", "This bill has changed since you opened it. Look at it again.");
  const day = eatDate(order.closedAt!), days = new Set([day, ...order.payments.map((p) => eatDate(p.createdAt))]);
  for (const d of days) if (isClosed(biz.id, d)) throw conflict("month_closed", `${monthOf(d)} is closed in the books. Reopen it at Month end first.`);
  return { order, days, day };
}
/** The same correction sent again answers with the bill as it is now. */
const askOf = (kind: Correction["kind"], orderId: string, b: z.infer<typeof cancelBody>) => sha256(JSON.stringify([kind, orderId, b]));
function replayed(biz: BizRow, orderId: string, b: z.infer<typeof cancelBody>, kind: Correction["kind"]): Order | null {
  const [c] = log("AND key LIKE '%:' || ?", b.id);
  if (!c) return null;
  if (c.ask !== askOf(kind, orderId, b)) throw conflict("id_conflict", "Correction id already in use");
  return loadOrder(biz.id, orderId);
}

function finish(biz: BizRow, staff: StaffRow, s: Sale, b: z.infer<typeof cancelBody>, kind: Correction["kind"], now: number): Order {
  const { order: o } = s, after = loadOrder(biz.id, o.id)!;
  const c: Correction = {
    id: b.id, at: now, staffId: staff.id, staffName: staff.name, orderId: o.id, number: o.number, receiptNo: o.receiptNo, day: s.day,
    kind, reason: b.reason, total: o.total, ...(o.paid > o.total ? { change: o.paid - o.total } : {}), before: o.payments, after: after.payments, ask: askOf(kind, o.id, b),
  };
  run("INSERT INTO meta (key, value) VALUES (?, ?)", `${LOG}${String(now).padStart(14, "0")}:${b.id}`, JSON.stringify(c));
  // An action every app knows already, so that all of them show the bill as it is now.
  emit(biz.id, "order", o.id, after, kind === "cancel" ? "voided" : "payment", now);
  for (const d of s.days) syncSalesDay(biz.id, d, now);
  return after;
}

/** The whole list of payments as it should have been. They add up to the bill: change is not a payment. Each stays on the day it was taken. */
export function correctPayments(biz: BizRow, staff: StaffRow, orderId: string, b: z.infer<typeof paymentsBody>, now = Date.now()): Order {
  const again = replayed(biz, orderId, b, "payments");
  if (again) return again;
  const s = sale(biz, orderId, b.seen), { order: o } = s, rows = o.payments;
  const sum = b.payments.reduce((t, p) => t + p.amount, 0);
  if (sum !== o.total) throw unprocessable(`The payments add up to ${sum}; the bill is ${o.total}`);
  const known = new Set([...readMethods(get("SELECT paymentMethods FROM businesses WHERE id = ?", biz.id)?.paymentMethods).filter((m) => !m.removed).map((m) => m.id), ...rows.map((r) => r.method)]);
  const kept = b.payments.flatMap((p) => p.id ? [p.id] : []);
  if (new Set(kept).size !== kept.length || kept.some((k) => !rows.some((r) => r.id === k))) throw unprocessable("A payment is not on this bill");
  for (const p of b.payments) if (!known.has(p.method)) throw unprocessable(`Unknown payment method ${p.method}`);
  const closing = new Map(all<{ id: string; closeId: string | null }>("SELECT id, closeId FROM payments WHERE orderId = ?", orderId).map((r) => [r.id, r.closeId]));
  for (const r of rows) if (!kept.includes(r.id)) run("DELETE FROM payments WHERE id = ?", r.id);
  for (const p of b.payments) if (p.id) run("UPDATE payments SET method = ?, amount = ?, reference = ? WHERE id = ?", p.method, p.amount, p.reference ?? null, p.id);
  // An added payment is money that another one lost, so it belongs to the day, the cashier and the closing (shifts.ts) of that one. A bill can be paid over several days.
  const lost = netPayments(o).map((p) => ({ from: p, left: p.amount - (b.payments.find((x) => x.id === p.id)?.amount ?? 0) })).filter((x) => x.left > 0);
  for (const p of b.payments.filter((x) => !x.id)) {
    let need = p.amount;
    const parts = new Map<string, { from: (typeof rows)[number]; amount: number }>();
    for (const x of [...lost].sort((x, y) => Number(y.left === p.amount) - Number(x.left === p.amount))) {
      const n = Math.min(need, x.left), day = `${eatDate(x.from.createdAt)}|${closing.get(x.from.id) ?? "-"}`;
      if (!n) continue;
      x.left -= n; need -= n;
      parts.set(day, { from: parts.get(day)?.from ?? x.from, amount: (parts.get(day)?.amount ?? 0) + n });
    }
    for (const { from, amount } of parts.values()) run("INSERT INTO payments (id, orderId, businessId, method, amount, reference, staffId, createdAt, closeId) VALUES (?,?,?,?,?,?,?,?,?)",
      randomUUID(), orderId, biz.id, p.method, amount, p.reference ?? null, from.staffId, from.createdAt, closing.get(from.id) ?? null);
  }
  run("UPDATE orders SET paid = ?, updatedAt = ? WHERE id = ?", sum, Math.max(now, o.updatedAt + 1), orderId);
  return finish(biz, staff, s, b, "payments", now);
}

/** A sale that never happened (a test, a bill entered twice). The bill stays in the list as void, with its receipt number, and leaves no gap. */
export function cancelSale(biz: BizRow, staff: StaffRow, orderId: string, b: z.infer<typeof cancelBody>, now = Date.now()): Order {
  const again = replayed(biz, orderId, b, "cancel");
  if (again) return again;
  const s = sale(biz, orderId, b.seen), m = monthOf(s.day);
  if (s.order.vat > 0 && booksRow(biz.id).booksFrom && vatDeclared(biz, m)) throw conflict("vat_declared", `The VAT of ${m} is already declared, with this sale in it.`);
  run("DELETE FROM payments WHERE orderId = ?", orderId);
  // Just newer than the paid bill, so no till puts that one back, but not "now": a kitchen printer must not be told to stop cooking what was eaten long ago.
  run("UPDATE orders SET status = 'void', paid = 0, voidReason = ?, updatedAt = updatedAt + 1 WHERE id = ?", b.reason, orderId);
  return finish(biz, staff, s, b, "cancel", now);
}
