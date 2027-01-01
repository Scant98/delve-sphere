import { vatOf } from "../lib/money.ts";
import type { TillReport } from "../lib/types.ts";
import { all } from "./db.ts";
import { unprocessable } from "./http.ts";
import { DAY, eatDate, eatDateToMs } from "./time.ts";
import type { BizRow } from "./auth.ts";

/** "YYYY-MM-DD" (an EAT day) or epoch ms. `end` => exclusive upper bound (end of that day). */
export function parseTime(s: string, end: boolean): number {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const ms = eatDateToMs(s);
    if (Number.isNaN(ms) || eatDate(ms) !== s) throw unprocessable(`invalid date ${s}`);
    return end ? ms + DAY : ms;
  }
  if (/^\d{1,15}$/.test(s)) return Number(s);
  throw unprocessable(`invalid time ${s}; use YYYY-MM-DD or epoch ms`);
}

export function summary(biz: BizRow, q: URLSearchParams, now = Date.now(), top = 10) {
  const today = eatDate(now);
  const from = parseTime(q.get("from") || today, false), to = parseTime(q.get("to") || q.get("from") || today, true);
  if (to <= from) throw unprocessable("'to' must not be before 'from'");
  if (to - from > 93 * DAY) throw unprocessable("range is limited to 93 days");
  const orders = all<{ id: string; staffId: string; total: number; paid: number; discount: number; vatRate: number; closedAt: number; staffName: string }>(
    `SELECT o.id, o.staffId, o.total, o.paid, o.discount, o.vatRate, o.closedAt, s.name AS staffName FROM orders o JOIN staff s ON s.id = o.staffId
     WHERE o.businessId = ? AND o.status = 'paid' AND o.closedAt >= ? AND o.closedAt < ?`, biz.id, from, to);
  let gross = 0, vat = 0, discounts = 0;
  // Takings per method, for the period and for each day. Change is always handed back in cash, so it is netted off cash: sum(byMethod) === gross.
  const byMethod: Record<string, number> = {}, payments: Record<string, number> = {}, byDay = new Map<string, { orders: number; gross: number; byMethod: Record<string, number> }>();
  const take = (closedAt: number, method: string, amount: number) => {
    const day = byDay.get(eatDate(closedAt))!.byMethod;
    byMethod[method] = (byMethod[method] ?? 0) + amount; day[method] = (day[method] ?? 0) + amount;
  };
  const byStaff = new Map<string, { staffId: string; name: string; orders: number; gross: number }>();
  for (const o of orders) {
    gross += o.total; vat += vatOf(o.total, o.vatRate); discounts += o.discount;
    const d = byDay.get(eatDate(o.closedAt)) ?? { orders: 0, gross: 0, byMethod: {} };
    d.orders++; d.gross += o.total; byDay.set(eatDate(o.closedAt), d);
    if (o.paid > o.total) take(o.closedAt, "cash", o.total - o.paid);
    const s = byStaff.get(o.staffId) ?? { staffId: o.staffId, name: o.staffName, orders: 0, gross: 0 };
    s.orders++; s.gross += o.total; byStaff.set(o.staffId, s);
  }
  for (const p of all<{ method: string; amount: number; closedAt: number }>(
    `SELECT p.method, p.amount, o.closedAt FROM payments p JOIN orders o ON o.id = p.orderId
     WHERE o.businessId = ? AND o.status = 'paid' AND o.closedAt >= ? AND o.closedAt < ?`, biz.id, from, to)) {
    take(p.closedAt, p.method, p.amount); payments[p.method] = (payments[p.method] ?? 0) + 1;
  }
  // Money taken in the period on bills that are not finished yet: received, but not a sale so far, so not in the figures above.
  const unfinished: Record<string, number> = {};
  for (const r of all<{ method: string; amount: number }>(
    `SELECT p.method, SUM(p.amount) amount FROM payments p JOIN orders o ON o.id = p.orderId
     WHERE p.businessId = ? AND o.status IN ('open','billing') AND p.createdAt >= ? AND p.createdAt < ? GROUP BY p.method`, biz.id, from, to)) unfinished[r.method] = r.amount;
  const topProducts = all<TillReport["topProducts"][number]>(
    `SELECT i.productId, MAX(i.name) AS name, SUM(i.qty) AS qty, SUM(i.qty * i.unitPrice) AS amount FROM order_items i JOIN orders o ON o.id = i.orderId
     WHERE o.businessId = ? AND o.status = 'paid' AND o.closedAt >= ? AND o.closedAt < ? AND i.voided = 0
     GROUP BY COALESCE(i.productId, 'typed:' || i.name) ORDER BY amount DESC, qty DESC LIMIT ?`, biz.id, from, to, top);
  return {
    orders: orders.length, gross, vat, net: gross - vat, discounts, byMethod, payments, unfinished,
    byDay: [...byDay].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, v]) => ({ date, ...v })),
    topProducts, byStaff: [...byStaff.values()].sort((a, b) => b.gross - a.gross),
  };
}
