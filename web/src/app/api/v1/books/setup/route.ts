import { json, route, BOOK_OWNERS } from "@/server/http";
import { tx } from "@/server/db";
import { setup, setupBody } from "@/server/books/ledger";

export const POST = route({ roles: BOOK_OWNERS }, async (c) => {
  const b = await c.body(setupBody);
  return json(tx(() => setup(c.biz, c.staff, b)));
});
