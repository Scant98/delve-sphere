import { json, route, OWNERS } from "@/server/http";
import { tx } from "@/server/db";
import { setup, setupBody } from "@/server/books/ledger";

export const POST = route({ roles: OWNERS }, async (c) => {
  const b = await c.body(setupBody);
  return json(tx(() => setup(c.biz, c.staff, b)));
});
