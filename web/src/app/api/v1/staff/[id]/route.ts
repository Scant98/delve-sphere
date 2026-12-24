import { recheck, requireFresh, json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { hashPin } from "@/server/auth";
import { deleteStaff, putStaff, staffBody } from "@/server/catalog";

export const PUT = route({ fresh: true, roles: MANAGERS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(staffBody);
  const pinHash = b.pin ? await hashPin(b.pin) : undefined;
  recheck(c);
  requireFresh(c);
  const r = tx(() => putStaff(c.biz, c.staff, id, b, pinHash, c.tokenHash));
  return json(r.view, r.created ? 201 : 200);
});

export const DELETE = route({ fresh: true, roles: MANAGERS }, (c) => {
  const id = pathId(c);
  tx(() => deleteStaff(c.biz, c.staff, id));
  return json({ ok: true });
});
