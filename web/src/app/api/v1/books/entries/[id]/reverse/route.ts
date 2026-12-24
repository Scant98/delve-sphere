import { recheck, requireFresh, json, route, pathId, BOOKS } from "@/server/http";
import { get, tx } from "@/server/db";
import { reverse, reverseBody } from "@/server/books/reverse";

export const POST = route({ roles: BOOKS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(reverseBody);
  if (get("SELECT 1 FROM payroll_runs WHERE businessId=? AND entryId=?", c.biz.id, id)) { recheck(c); requireFresh(c); }
  const r = tx(() => reverse(c.biz, c.staff, id, b));
  return json(r.entry, r.created ? 201 : 200);
});
