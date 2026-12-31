import { json, OWNERS, pathId, route } from "@/server/http";
import { tx } from "@/server/db";
import { correctPayments, mustBeUnlocked, paymentsBody } from "@/server/corrections";

export const PUT = route({ roles: OWNERS }, async (c) => {
  const id = pathId(c), b = await c.body(paymentsBody);
  return json(tx(() => { mustBeUnlocked(c); return correctPayments(c.biz, c.staff, id, b); }));
});
