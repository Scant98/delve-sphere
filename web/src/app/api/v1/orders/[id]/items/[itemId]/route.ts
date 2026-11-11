import { json, route, pathId, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { patchItem, patchItemBody } from "@/server/orders";

export const PATCH = route({ roles: SELLERS }, async (c) => {
  const id = pathId(c), itemId = pathId(c, "itemId");
  const b = await c.body(patchItemBody);
  return json(tx(() => patchItem(c.biz, c.staff, id, itemId, b)).order);
});
