import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { reverse, reverseBody } from "@/server/books/reverse";

export const POST = route({ roles: MANAGERS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(reverseBody);
  const r = tx(() => reverse(c.biz, c.staff, id, b));
  return json(r.entry, r.created ? 201 : 200);
});
