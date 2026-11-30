import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { payBill, paymentBody } from "@/server/books/suppliers";

export const POST = route({ roles: MANAGERS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(paymentBody);
  const r = tx(() => payBill(c.biz, c.staff, id, b));
  return json(r.bill, r.created ? 201 : 200);
});
