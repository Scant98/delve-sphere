import { tx } from "@/server/db";
import { json, MANAGERS, pathId, route } from "@/server/http";
import { deleteShift, putShift, shiftBody } from "@/server/work";

export const PUT = route({ roles: MANAGERS, fresh: true }, async c => {
  const body = await c.body(shiftBody);
  const result = tx(() => putShift(c.biz, c.staff, pathId(c), body));
  return json(result.shift, result.created ? 201 : 200);
});
export const DELETE = route({ roles: MANAGERS, fresh: true }, c => {
  tx(() => deleteShift(c.biz, pathId(c)));
  return json({ ok: true });
});
