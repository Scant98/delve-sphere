import { json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { entriesQuery, manualBody, postManual } from "@/server/books/ledger";

export const GET = route({ roles: MANAGERS }, (c) => json(entriesQuery(c.biz, c.req.nextUrl.searchParams)));
export const POST = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(manualBody);
  const r = tx(() => postManual(c.biz, c.staff, b));
  return json(r.entry, r.created ? 201 : 200);
});
