import { json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { incomeTaxBody, provideTax } from "@/server/books/tax";

export const POST = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(incomeTaxBody);
  const r = tx(() => provideTax(c.biz, c.staff, b));
  return json(r.entry, r.created ? 201 : 200);
});
