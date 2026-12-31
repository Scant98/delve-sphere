import type { Business, Order, OrderStatus, OrderType } from "@/lib/types";
import { methodName, methodShort } from "@/lib/pay-methods";
import { Badge } from "./ui";

export const TYPE_LABEL: Record<OrderType, string> = { dine_in: "Dine-in", takeaway: "Takeaway", counter: "Counter" };
const STATUS: Record<OrderStatus, { label: string; tone: "teal" | "warn" | "neutral" | "crit" }> = {
  open: { label: "Open", tone: "teal" },
  billing: { label: "Billing", tone: "warn" },
  paid: { label: "Paid", tone: "neutral" },
  void: { label: "Void", tone: "crit" },
};
export const StatusBadge = ({ status }: { status: OrderStatus }) => <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>;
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
