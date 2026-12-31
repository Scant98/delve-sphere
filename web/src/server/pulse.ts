// Kitchen Pulse on the server: the time a guest was promised, kitchen delays, and how well promises are kept. The estimate itself is src/lib/pos/pulse.ts.
import { z } from "zod";
import { aheadAt, FIRST_RULE, ENOUGH, measure, MIN, type Dish } from "../lib/pos/pulse.ts";
import type { Business, KitchenDelay, PulseReport } from "../lib/types.ts";
import type { BizRow, StaffRow } from "./auth.ts";
import { all, emit, get, run } from "./db.ts";
import { conflict, id, notFound, unprocessable } from "./http.ts";
import { loadOrder, type Result } from "./orders.ts";
import { DAY, eatDayStart } from "./time.ts";
import { toBusiness } from "./views.ts";

const HOUR = 60 * MIN;
export const promiseBody = z.object({ from: z.number().int().min(0).max(1e14), to: z.number().int().min(0).max(1e14) }).refine((b) => b.to > b.from && b.to - b.from <= 3 * HOUR, "to must be after from, by three hours at most");
export const delayBody = z.object({ categoryId: id.nullish(), minutes: z.number().int().min(0).max(120) });

/** A person told the guest this time. Until then an estimate is only an estimate. */
export function setPromise(biz: BizRow, staff: StaffRow, orderId: string, b: z.infer<typeof promiseBody>, now = Date.now()): Result {
  const o = loadOrder(biz.id, orderId);
  if (!o) throw notFound("Order");
  if (o.status === "void") throw conflict("order_closed", "Order was voided");
  if (!o.items.some((i) => !i.voided && i.sentAt)) throw conflict("nothing_to_send", "Nothing was sent to the kitchen yet");
  if (b.to < o.createdAt || b.to > o.createdAt + DAY) throw unprocessable("The time is not on the day of the order");
  if (o.promise?.from === b.from && o.promise.to === b.to) return { order: o, created: false };
  run("UPDATE orders SET promise = ?, updatedAt = ? WHERE id = ?", JSON.stringify({ from: b.from, to: b.to, at: now, by: staff.name, times: (o.promise?.times ?? 0) + 1 }), now, orderId);
  const order = loadOrder(biz.id, orderId)!;
  emit(biz.id, "order", orderId, order, "promised", now);
  return { order, created: false };
}

/** The kitchen says one station, or all of it, is behind. It ends by itself after an hour, so a forgotten one cannot go on. */
export function setDelay(biz: BizRow, staff: StaffRow, b: z.infer<typeof delayBody>, now = Date.now()): Business {
  const row = get<{ pulse: string | null; kitchenDelays: string | null }>("SELECT pulse, kitchenDelays FROM businesses WHERE id = ?", biz.id)!;
  if (!row.pulse) throw conflict("pulse_off", "Kitchen times are switched off");
  if (b.categoryId && !get("SELECT 1 FROM categories WHERE id = ? AND businessId = ? AND active = 1", b.categoryId, biz.id)) throw unprocessable("Unknown category");
  const rest = (JSON.parse(row.kitchenDelays ?? "[]") as KitchenDelay[]).filter((d) => d.until > now && (d.categoryId ?? null) !== (b.categoryId ?? null));
  if (b.minutes) rest.push({ ...(b.categoryId ? { categoryId: b.categoryId } : {}), minutes: b.minutes, until: now + HOUR, by: staff.name });
  run("UPDATE businesses SET kitchenDelays = ? WHERE id = ?", rest.length ? JSON.stringify(rest) : null, biz.id);
  const business = toBusiness(get("SELECT * FROM businesses WHERE id = ?", biz.id)!);
  emit(biz.id, "business", biz.id, business);
  return business;
}

export function pulseReport(biz: BizRow, now = Date.now()): PulseReport {
  // Promises of today whose food is finished.
  const told = all<{ until: number; times: number; ready: number }>(
    `SELECT json_extract(o.promise, '$.to') until, json_extract(o.promise, '$.times') times, MAX(i.readyAt) ready FROM orders o JOIN order_items i ON i.orderId = o.id
     WHERE o.businessId = ? AND o.createdAt >= ? AND o.status <> 'void' AND o.promise IS NOT NULL AND i.voided = 0 AND i.needsPrep = 1 GROUP BY o.id HAVING COUNT(*) = COUNT(i.readyAt)`, biz.id, eatDayStart(now));
  const late = told.filter((x) => x.ready > x.until);
  // Two weeks of finished dishes, by the moment they were sent.
  const rows = all<{ orderId: string; qty: number; sentAt: number; readyAt: number }>(
    `SELECT i.orderId, i.qty, i.sentAt, i.readyAt FROM order_items i JOIN orders o ON o.id = i.orderId WHERE i.businessId = ? AND i.needsPrep = 1 AND i.voided = 0 AND o.status <> 'void' AND i.readyAt IS NOT NULL AND i.sentAt >= ? ORDER BY i.sentAt DESC LIMIT 3000`, biz.id, now - 14 * DAY);
  const dishes: Dish[] = rows.map((r) => ({ ...r, done: true })).reverse(), rounds = Map.groupBy(dishes, (d) => `${d.orderId}:${d.sentAt}`);
  let first = 0;
  const l = [...rounds.values()].slice(-600).map((r) => {
    const sent = r[0].sentAt;
    while (dishes[first] && dishes[first].sentAt < sent - 3 * HOUR) first++;   // in order of time, so older ones are done with
    const near: Dish[] = [];
    for (let i = first; i < dishes.length && dishes[i].sentAt < sent; i++) near.push(dishes[i]);
    return { queue: aheadAt(near, r[0].orderId, sent) + r.reduce((n, d) => n + d.qty, 0), minutes: (Math.max(...r.map((d) => d.readyAt!)) - sent) / MIN };
  });
  const mins = l.map((x) => x.minutes).sort((a, b) => a - b);
  return { promised: told.length, kept: told.length - late.length, late: late.length, moved: told.filter((x) => x.times > 1).length, finished: l.length, enough: ENOUGH, typical: mins.length ? Math.round(mins[Math.floor(mins.length / 2)]) : undefined, measured: measure(l) ?? undefined, standard: FIRST_RULE };
}
