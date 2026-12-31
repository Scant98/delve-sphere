import { json, route, pathId } from "@/server/http";
import { tx } from "@/server/db";
import { deliveryBody, setDelivery } from "@/server/orders";

export const PATCH = route({ roles: ["cashier", "manager", "owner"] }, async (c) => {
  const id = pathId(c);
  const b = await c.body(deliveryBody);
  return json(tx(() => setDelivery(c.biz, id, b)).order);
});
