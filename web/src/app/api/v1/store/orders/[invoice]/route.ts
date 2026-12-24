import { json } from "@/server/http";
import { storeRoute } from "@/server/store/customers";
import { cancelOwn, ownOrder, refreshPayments } from "@/server/store/orders";

export const GET = storeRoute(async (c) => {
  ownOrder(c.customer, c.params.invoice);
  await refreshPayments(c.params.invoice);
  return json({ order: ownOrder(c.customer, c.params.invoice) });
});
/** Cancel, while nothing has been paid. */
export const DELETE = storeRoute(async (c) => {
  ownOrder(c.customer, c.params.invoice);
  await refreshPayments(c.params.invoice);
  return json({ order: cancelOwn(c.customer, c.params.invoice) });
});
