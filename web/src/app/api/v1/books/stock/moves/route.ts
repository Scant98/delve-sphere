import { json, route, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { moveBody, postMove } from "@/server/books/stock";

export const POST = route({ roles: BOOKS }, async (c) => {
  const b = await c.body(moveBody);
  const r = tx(() => postMove(c.biz, c.staff, b));
  return json(r.move, r.created ? 201 : 200);
});
