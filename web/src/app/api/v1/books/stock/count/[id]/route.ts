import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { deleteCount } from "@/server/books/stock";

export const DELETE = route({ roles: MANAGERS }, (c) => {
  const id = pathId(c);
  tx(() => deleteCount(c.biz, id));
  return json({ ok: true });
});
