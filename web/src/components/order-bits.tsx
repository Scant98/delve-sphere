import { Fragment } from "react";
import type { Business, Order, OrderStatus, OrderType } from "@/lib/types";
import { methodName, methodShort } from "@/lib/pay-methods";
import { Amount, Status } from "./office-bits";
import { Badge, cx } from "./ui";

export const TYPE_LABEL: Record<OrderType, string> = { dine_in: "Dine-in", takeaway: "Takeaway", counter: "Counter" };
const STATUS: Record<OrderStatus, { label: string; tone: "teal" | "warn" | "neutral" | "crit" }> = {
  open: { label: "Open", tone: "teal" },
  billing: { label: "Billing", tone: "warn" },
  paid: { label: "Paid", tone: "neutral" },
  void: { label: "Void", tone: "crit" },
};
export const OrderState = ({ status }: { status: OrderStatus }) => <Status tone={STATUS[status].tone}>{STATUS[status].label}</Status>;
export const itemCount = (o: Order) => o.items.filter((i) => !i.voided).reduce((n, i) => n + i.qty, 0);

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Distinct payment methods of an order, in the order they were first used. */
export const methodsOf = (o: Pick<Order, "payments">) => [...new Set(o.payments.map((p) => p.method))];
/** Mode(s) of payment as compact badges; renders nothing for an unpaid order. */
export function MethodBadges({ order, business }: { order: Pick<Order, "payments">; business: Business | null }) {
  const ms = methodsOf(order);
  if (!ms.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      <span className="sr-only">Paid by</span>
      {ms.map((m) => <span key={m} title={methodName(business, m)}><Badge tone={m === "cash" ? "neutral" : "teal"}>{methodShort(business, m)}</Badge></span>)}
    </span>
  );
}

/** One order in a list: number, place and amount, below them the details and how it stands. `wide`: all on one line where the page has the room. */
export function OrderLine({ o, place, details, business, wide }: { o: Order; place: string; details: string[]; business: Business | null; wide?: boolean }) {
  const row = cx("flex items-start justify-between gap-x-4", wide && "lg:contents");
  return (
    <span className={cx("block space-y-1", wide && "lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_minmax(0,2fr)_8rem] lg:items-center lg:gap-x-4 lg:space-y-0")}>
      <span className={row}>
        <span className="min-w-0 break-words"><span className="tnum mr-1 font-semibold">#{o.number}</span> {place}</span>
        <Amount n={o.total} className={cx("text-right font-semibold", wide && "lg:order-last")} />
      </span>
      <span className={row}>
        <span className="text-sm text-signal">{details.map((d, i) => <Fragment key={i}>{i > 0 && " · "}<span className="whitespace-nowrap">{d}</span></Fragment>)}</span>
        <span className="flex flex-wrap-reverse items-center justify-end gap-x-2.5 gap-y-1 *:justify-end"><MethodBadges order={o} business={business} /><OrderState status={o.status} /></span>
      </span>
    </span>
  );
}
