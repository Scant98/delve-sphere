import { json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { depreciationBody, chargeDepreciation } from "@/server/books/assets";

export const POST = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(depreciationBody);
  const r = tx(() => chargeDepreciation(c.biz, c.staff, b));
  return json(r.entry, r.created ? 201 : 200);
});
