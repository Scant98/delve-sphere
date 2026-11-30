import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { absenceBody, deleteAbsence, putAbsence } from "@/server/books/people";

export const PUT = route({ roles: MANAGERS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(absenceBody);
  const r = tx(() => putAbsence(c.biz, id, b));
  return json(r.view, r.created ? 201 : 200);
});
export const DELETE = route({ roles: MANAGERS }, (c) => {
  const id = pathId(c);
  tx(() => deleteAbsence(c.biz, id));
  return json({ ok: true });
});
