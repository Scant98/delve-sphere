import { json, route, pathId, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { deleteMove } from "@/server/books/stock";

export const DELETE = route({ roles: BOOKS }, (c) => {
  const id = pathId(c);
  tx(() => deleteMove(c.biz, id));
  return json({ ok: true });
});
