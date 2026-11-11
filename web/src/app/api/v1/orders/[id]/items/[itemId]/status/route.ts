import { json, route, pathId } from "@/server/http";
import { tx } from "@/server/db";
import { setItemStatus, statusBody } from "@/server/orders";

export const POST = route({}, async (c) => {
  const id = pathId(c), itemId = pathId(c, "itemId");
  const b = await c.body(statusBody);
  return json(tx(() => setItemStatus(c.biz, c.staff, id, itemId, b.status)).order);
});
