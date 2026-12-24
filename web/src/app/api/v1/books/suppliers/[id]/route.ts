import { json, route, pathId, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { putSupplier, supplierBody } from "@/server/books/suppliers";

export const PUT = route({ roles: BOOKS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(supplierBody);
  const r = tx(() => putSupplier(c.biz, id, b));
  return json(r.view, r.created ? 201 : 200);
});
