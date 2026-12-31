import { json, OWNERS, pathId, route } from "@/server/http";
import { tx } from "@/server/db";
import { cancelBody, cancelSale, mustBeUnlocked } from "@/server/corrections";

export const POST = route({ roles: OWNERS }, async (c) => {
  const id = pathId(c), b = await c.body(cancelBody);
  return json(tx(() => { mustBeUnlocked(c); return cancelSale(c.biz, c.staff, id, b); }));
});
