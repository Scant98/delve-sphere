import { json, route, pathId, notFound } from "@/server/http";
import { loadOrder } from "@/server/orders";

export const GET = route({}, (c) => {
  const o = loadOrder(c.biz.id, pathId(c));
  if (!o) throw notFound("Order");
  return json(o);
});
