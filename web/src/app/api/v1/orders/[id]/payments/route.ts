import { json, route, pathId } from "@/server/http";
import { tx } from "@/server/db";
import { addPayment, paymentBody } from "@/server/orders";

export const POST = route({ roles: ["cashier", "manager", "owner"] }, async (c) => {
  const id = pathId(c);
  const b = await c.body(paymentBody);
  const r = tx(() => addPayment(c.biz, c.staff, id, b));
  return json(r.order, r.created ? 201 : 200);
});
