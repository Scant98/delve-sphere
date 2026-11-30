import { json, route, OWNERS } from "@/server/http";
import { tx } from "@/server/db";
import { monthBody, reopenMonth } from "@/server/books/close";

export const POST = route({ roles: OWNERS }, async (c) => {
  const b = await c.body(monthBody);
  return json(tx(() => reopenMonth(c.biz, c.staff, b)));
});
