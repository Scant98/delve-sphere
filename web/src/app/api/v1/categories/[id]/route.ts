import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { deleteCategory, putCategory, categoryBody } from "@/server/catalog";

export const PUT = route({ roles: MANAGERS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(categoryBody);
  const r = tx(() => putCategory(c.biz, id, b));
  return json(r.view, r.created ? 201 : 200);
});

export const DELETE = route({ roles: MANAGERS }, (c) => {
  const id = pathId(c);
  tx(() => deleteCategory(c.biz, id));
  return json({ ok: true });
});
