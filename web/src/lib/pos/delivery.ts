// Where a delivery stands, and what each rider still has to hand in. Everything is worked out from the orders, so every till agrees.
import type { Order, Rider } from "../types.ts";
import { balanceOf, isClosed } from "./ops.ts";

export const STAGES = ["cook", "ready", "out", "done"] as const;
export type Stage = (typeof STAGES)[number];
export function stageOf(o: Order): Stage {
  if (o.delivery?.doneAt) return "done";
  if (o.delivery?.outAt) return "out";
  return o.items.some((i) => !i.voided && (i.status === "draft" || i.status === "new" || i.status === "preparing")) ? "cook" : "ready";
}
/** Work in progress, whatever day it began, and what was finished today. */
export const deliveriesOf = (orders: Order[], day: number) => orders.filter((o) => o.delivery && o.status !== "void" && (!isClosed(o) || !o.delivery.doneAt || (o.closedAt ?? 0) >= day));
/** Money still to come from this delivery. */
export const toCollect = (o: Order) => (o.status === "paid" ? 0 : balanceOf(o));

export interface RiderNow { id: string; name: string; phone?: string; out: Order[]; owes: number; gone: boolean }
/** The riders of the set-up, and any who left it while still carrying an order or its money. */
export function ridersNow(riders: Rider[], list: Order[]): RiderNow[] {
  const all = [...riders.map((r) => ({ ...r, gone: false }))] as { id: string; name: string; phone?: string; gone: boolean }[];
  for (const o of list) if (o.delivery?.riderId && !all.some((r) => r.id === o.delivery!.riderId) && (stageOf(o) === "out" || (stageOf(o) === "done" && toCollect(o)))) all.push({ id: o.delivery.riderId, name: o.delivery.riderName ?? "?", gone: true });
  return all.map((r) => {
    const mine = list.filter((o) => o.delivery?.riderId === r.id);
    return { ...r, out: mine.filter((o) => stageOf(o) === "out"), owes: mine.filter((o) => stageOf(o) === "done").reduce((n, o) => n + toCollect(o), 0) };
  });
}
/** Minutes left until the promised time; negative = late. Undefined when nothing was promised or it is over. */
export const minutesLeft = (o: Order, now: number) => (o.delivery?.dueAt && !o.delivery.doneAt ? Math.round((o.delivery.dueAt - now) / 60_000) : undefined);
