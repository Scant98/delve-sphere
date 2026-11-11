import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { voidBody, voidOrder } from "@/server/orders";

export const POST = route({ roles: MANAGERS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(voidBody);
  return json(tx(() => voidOrder(c.biz, id, b.reason)).order);
});
