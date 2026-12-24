import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { clock, clockBody } from "@/server/attendance";

export const POST = route({ clock: true }, async (c) => {
  const b = await c.body(clockBody);
  const r = tx(() => clock(c.biz, c.staff, b));
  return json(r.result, r.created ? 201 : 200);
});
