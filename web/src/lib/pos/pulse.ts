// Kitchen Pulse: when will this order be ready, and why. Plain counting, no AI: the same rule runs on every device, also without internet, and on the server for the figures.
import type { Business, KitchenDelay, Order, OrderItem, Product } from "../types.ts";

export const MIN = 60_000, STEP = 5 * MIN;
/** An order nobody finished hours ago does not hold up today's queue. */
const STALE = 3 * 3600_000;
export interface PulseRule { base: number; per: number; spread: number }
export const FIRST_RULE: PulseRule = { base: 6, per: 1.5, spread: 8 };

/** One dish line on its way through the kitchen. */
export interface Dish { orderId: string; qty: number; sentAt: number; readyAt?: number; done: boolean }
export const isDone = (i: Pick<OrderItem, "status" | "readyAt">) => i.readyAt !== undefined || i.status === "ready" || i.status === "served";
export function dishesOf(orders: Order[], cooked: (productId: string) => boolean): Dish[] {
  return orders.flatMap((o) => (o.status === "void" ? [] : o.items.filter((i) => !i.voided && i.sentAt && cooked(i.productId) && (i.status !== "served" || i.readyAt !== undefined))
    .map((i) => ({ orderId: o.id, qty: i.qty, sentAt: i.sentAt!, readyAt: i.readyAt, done: isDone(i) }))));
}
/** Dishes of other orders that were in the kitchen when this one arrived. Later ones wait behind it. */
export const aheadAt = (all: Dish[], orderId: string, at: number) => all.reduce((n, d) => (d.orderId !== orderId && d.sentAt < at && d.sentAt > at - STALE && (d.done ? (d.readyAt ?? 0) > at : true) ? n + d.qty : n), 0);

export interface Estimate { from: number; to: number; own: number; ahead: number; base: number; per: number; delay?: KitchenDelay; /** Minutes the kitchen is behind its own plan. */ behind: number }
interface Kitchen { orders: Order[]; products: Product[]; business: Business; now: number }
export const cooks = (products: Product[]) => { const set = new Set(products.filter((p) => p.needsPrep).map((p) => p.id)); return (id: string) => set.has(id); };
export const delaysNow = (b: Business | null, now: number) => (b?.pulse?.delays ?? []).filter((d) => d.until > now);

/** For an order in the kitchen; or, with `draft`, for lines that are about to be sent. Null when the kitchen has nothing to do for it. */
export function estimate(k: Kitchen, o: Order | null, draft?: { productId: string; qty: number }[]): Estimate | null {
  const rule = k.business.pulse;
  if (!rule) return null;
  const cooked = cooks(k.products), all = dishesOf(k.orders, cooked);
  const mine = draft ? draft.filter((i) => cooked(i.productId)) : (o?.items ?? []).filter((i) => !i.voided && i.sentAt && cooked(i.productId) && !isDone(i));
  if (!mine.length || o?.status === "void") return null;
  const id = o?.id ?? "", sent = draft ? k.now : Math.max(...mine.map((i) => (i as OrderItem).sentAt!)), own = mine.reduce((n, i) => n + i.qty, 0), ahead = aheadAt(all, id, sent);
  const kinds = new Set(mine.map((i) => k.products.find((p) => p.id === i.productId)?.categoryId));
  // Stations work side by side, so the longest delay counts, not their sum.
  const delay = delaysNow(k.business, k.now).filter((d) => !d.categoryId || kinds.has(d.categoryId)).sort((a, b) => b.minutes - a.minutes)[0];
  const plan = sent + (rule.base + rule.per * (ahead + own) + (delay?.minutes ?? 0)) * MIN;
  const left = all.reduce((n, d) => (d.orderId !== id && !d.done && d.sentAt < sent && d.sentAt > k.now - STALE ? n + d.qty : n), 0) + own, soonest = k.now + rule.per * left * MIN, at = Math.max(plan, soonest);
  return { from: Math.floor(at / STEP) * STEP, to: Math.ceil((at + rule.spread * MIN) / STEP) * STEP, own, ahead, base: rule.base, per: rule.per, delay, behind: Math.max(0, Math.round((soonest - plan) / MIN)) };
}
/** The guest was told a time that no longer holds. Small shifts stay quiet: nobody wants a message every five minutes. */
export const outdated = (o: Order, e: Estimate | null) => !!o.promise && !!e && (e.to - o.promise.to >= 2 * STEP || e.from >= o.promise.to);
export const sooner = (o: Order, e: Estimate | null) => !!o.promise && !!e && o.promise.to - e.to >= 2 * STEP;

/** What the kitchen really did: minutes against dishes in the queue, a straight line through the finished orders. Null without enough of them. */
export const ENOUGH = 30;
export function measure(rounds: { queue: number; minutes: number }[]): PulseRule | null {
  const l = rounds.filter((r) => r.minutes >= 1 && r.minutes <= 180);
  if (l.length < ENOUGH) return null;
  const n = l.length, mx = l.reduce((s, r) => s + r.queue, 0) / n, my = l.reduce((s, r) => s + r.minutes, 0) / n, vx = l.reduce((s, r) => s + (r.queue - mx) ** 2, 0);
  const per = Math.min(15, Math.max(0, vx ? l.reduce((s, r) => s + (r.queue - mx) * (r.minutes - my), 0) / vx : 0));
  const off = l.map((r) => r.minutes - per * r.queue).sort((a, b) => a - b), at = (p: number) => off[Math.min(n - 1, Math.floor(p * n))];   // 7 of 10 orders fall between these
  const base = Math.min(90, Math.max(0, Math.round(at(0.15)))), spread = Math.min(60, Math.max(5, Math.round(at(0.85) - at(0.15))));
  return { base, per: Math.round(per * 10) / 10, spread };
}
