import { vatOf } from "../lib/money.ts";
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

export function summary(biz: BizRow, q: URLSearchParams, now = Date.now()) {
  const today = eatDate(now);
  const from = parseTime(q.get("from") || today, false), to = parseTime(q.get("to") || q.get("from") || today, true);
  if (to <= from) throw unprocessable("'to' must not be before 'from'");
  if (to - from > 93 * DAY) throw unprocessable("range is limited to 93 days");
  const orders = all<{ id: string; staffId: string; total: number; discount: number; vatRate: number; closedAt: number; staffName: string }>(
    `SELECT o.id, o.staffId, o.total, o.discount, o.vatRate, o.closedAt, s.name AS staffName FROM orders o JOIN staff s ON s.id = o.staffId
     WHERE o.businessId = ? AND o.status = 'paid' AND o.closedAt >= ? AND o.closedAt < ?`, biz.id, from, to);
  let gross = 0, vat = 0, discounts = 0;
  const byDay = new Map<string, { orders: number; gross: number }>();
  const byStaff = new Map<string, { staffId: string; name: string; orders: number; gross: number }>();
  for (const o of orders) {
    gross += o.total; vat += vatOf(o.total, o.vatRate); discounts += o.discount;
    const d = byDay.get(eatDate(o.closedAt)) ?? { orders: 0, gross: 0 };
    d.orders++; d.gross += o.total; byDay.set(eatDate(o.closedAt), d);
    const s = byStaff.get(o.staffId) ?? { staffId: o.staffId, name: o.staffName, orders: 0, gross: 0 };
    s.orders++; s.gross += o.total; byStaff.set(o.staffId, s);
  }
  // Takings per method. Change is always handed back in cash, so it is netted off cash: sum(byMethod) === gross.
  const byMethod: Record<string, number> = {};
  for (const r of all<{ method: string; amount: number }>(
    `SELECT p.method, SUM(p.amount) amount FROM payments p JOIN orders o ON o.id = p.orderId
     WHERE o.businessId = ? AND o.status = 'paid' AND o.closedAt >= ? AND o.closedAt < ? GROUP BY p.method`, biz.id, from, to)) byMethod[r.method] = r.amount;
  const change = all<{ c: number }>("SELECT COALESCE(SUM(paid - total), 0) c FROM orders WHERE businessId = ? AND status = 'paid' AND closedAt >= ? AND closedAt < ?", biz.id, from, to)[0].c;
  if (change) byMethod.cash = (byMethod.cash ?? 0) - change;
  const topProducts = all(
    `SELECT i.productId, MAX(i.name) AS name, SUM(i.qty) AS qty, SUM(i.qty * i.unitPrice) AS amount FROM order_items i JOIN orders o ON o.id = i.orderId
     WHERE o.businessId = ? AND o.status = 'paid' AND o.closedAt >= ? AND o.closedAt < ? AND i.voided = 0 AND i.productId <> o.businessId   -- the delivery fee is not a product
     GROUP BY i.productId ORDER BY amount DESC, qty DESC LIMIT 10`, biz.id, from, to);
  return {
    orders: orders.length, gross, vat, net: gross - vat, discounts, byMethod,
    byDay: [...byDay].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, v]) => ({ date, ...v })),
    topProducts, byStaff: [...byStaff.values()].sort((a, b) => b.gross - a.gross),
  };
}
