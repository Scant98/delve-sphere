import { json, route, SELLERS } from "@/server/http";
import { readTx, tx } from "@/server/db";
import { closeBody, closeShift, shiftView } from "@/server/shifts";

export const GET = route({ roles: SELLERS }, (c) => json(readTx(() => shiftView(c.biz, c.staff))));

export const POST = route({ roles: SELLERS }, async (c) => {
  const b = await c.body(closeBody);
  const r = tx(() => closeShift(c.biz, c.staff, b));
  return json(r.close, r.created ? 201 : 200);
});
