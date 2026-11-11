import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { deleteProduct, putProduct, productBody } from "@/server/catalog";

export const PUT = route({ roles: MANAGERS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(productBody);
  const r = tx(() => putProduct(c.biz, id, b));
  return json(r.view, r.created ? 201 : 200);
});

export const DELETE = route({ roles: MANAGERS }, (c) => {
  const id = pathId(c);
  tx(() => deleteProduct(c.biz, id));
  return json({ ok: true });
});
