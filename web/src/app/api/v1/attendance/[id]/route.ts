import { json, route, pathId, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { deleteRecord, putRecord, recordBody } from "@/server/attendance";

export const PUT = route({ roles: BOOKS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(recordBody);
  const r = tx(() => putRecord(c.biz, c.staff, id, b));
  return json(r.view, r.created ? 201 : 200);
});
export const DELETE = route({ roles: BOOKS }, (c) => {
  const id = pathId(c);
  tx(() => deleteRecord(c.biz, id));
  return json({ ok: true });
});
