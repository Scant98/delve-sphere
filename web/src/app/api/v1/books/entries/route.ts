import { json, route, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { entriesQuery, manualBody, postManual } from "@/server/books/ledger";

export const GET = route({ roles: BOOKS }, (c) => json(entriesQuery(c.biz, c.req.nextUrl.searchParams)));
export const POST = route({ roles: BOOKS }, async (c) => {
  const b = await c.body(manualBody);
  const r = tx(() => postManual(c.biz, c.staff, b));
  return json(r.entry, r.created ? 201 : 200);
});
