import { json, route, pathId, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { itemBody, putItem } from "@/server/books/stock";

export const PUT = route({ roles: BOOKS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(itemBody);
  const r = tx(() => putItem(c.biz, c.staff, id, b));
  return json(r.view, r.created ? 201 : 200);
});
