import { json, route, pathId, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { addItems, addItemsBody } from "@/server/orders";

export const POST = route({ roles: SELLERS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(addItemsBody);
  const r = tx(() => addItems(c.biz, id, b));
  return json(r.order, r.created ? 201 : 200);
});
