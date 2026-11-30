import { json, route, pathId } from "@/server/http";
import { tx } from "@/server/db";
import { discountBody, setDiscount } from "@/server/orders";

export const POST = route({ roles: ["cashier", "manager", "owner"] }, async (c) => {
  const id = pathId(c);
  const b = await c.body(discountBody);
  return json(tx(() => setDiscount(c.biz, c.staff, id, b)).order);
});
