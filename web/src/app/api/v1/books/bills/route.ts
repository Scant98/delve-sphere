import { json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { billBody, postBill } from "@/server/books/suppliers";

export const POST = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(billBody);
  const r = tx(() => postBill(c.biz, c.staff, b));
  return json(r.bill, r.created ? 201 : 200);
});
