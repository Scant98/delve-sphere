import { json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { countBody, postCount } from "@/server/books/money";

export const POST = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(countBody);
  const r = tx(() => postCount(c.biz, c.staff, b));
  return json(r.count, r.created ? 201 : 200);
});
