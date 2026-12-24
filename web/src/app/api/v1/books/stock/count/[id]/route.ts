import { json, route, pathId, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { deleteCount } from "@/server/books/stock";

export const DELETE = route({ roles: BOOKS }, (c) => {
  const id = pathId(c);
  tx(() => deleteCount(c.biz, id));
  return json({ ok: true });
});
