import { json, route, pathId, MANAGERS, type Ctx } from "@/server/http";
import { tx } from "@/server/db";
import { deleteMethod, methodBody, putMethod } from "@/server/catalog";
import { isStandard } from "@/lib/pay-methods";

const methodId = (c: Ctx) => (isStandard(c.params.id) ? c.params.id : pathId(c));

export const PUT = route({ roles: MANAGERS }, async (c) => {
  const id = methodId(c), b = await c.body(methodBody);
  const r = tx(() => putMethod(c.biz, id, b));
  return json(r.view, r.created ? 201 : 200);
});

export const DELETE = route({ roles: MANAGERS }, (c) => {
  const id = methodId(c);
  tx(() => deleteMethod(c.biz, id));
  return json({ ok: true });
});
