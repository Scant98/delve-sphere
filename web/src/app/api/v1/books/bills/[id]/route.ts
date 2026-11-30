import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { deleteBill } from "@/server/books/suppliers";

export const DELETE = route({ roles: MANAGERS }, (c) => {
  const id = pathId(c);
  tx(() => deleteBill(c.biz, id));
  return json({ ok: true });
});
