import { tx } from "@/server/db";
import { json, MANAGERS, pathId, route } from "@/server/http";
import { decide, decisionBody } from "@/server/work";

export const POST = route({ roles: MANAGERS, fresh: true }, async c => {
  const body = await c.body(decisionBody);
  return json(tx(() => decide(c.biz, c.staff, pathId(c), body)));
});
