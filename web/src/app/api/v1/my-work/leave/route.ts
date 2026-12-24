import { tx } from "@/server/db";
import { json, route } from "@/server/http";
import { leaveBody, requestLeave } from "@/server/work";

export const POST = route({ fresh: true }, async c => {
  const body = await c.body(leaveBody);
  return json(tx(() => requestLeave(c.biz, c.staff, body)), 201);
});
