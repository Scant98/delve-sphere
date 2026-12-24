import { json, route, pathId, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { actOnLine, lineBody } from "@/server/books/bank";

export const POST = route({ roles: BOOKS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(lineBody);
  const r = tx(() => actOnLine(c.biz, c.staff, id, b));
  return json(r.line, r.created ? 201 : 200);
});
