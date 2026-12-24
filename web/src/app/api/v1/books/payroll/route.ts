import { json, route, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { payrollBody, runPayroll, payroll } from "@/server/books/people";
import { month, q } from "@/server/books/ledger";

export const GET = route({ fresh: true, roles: BOOKS }, (c) => json(payroll(c.biz, q(c.req.nextUrl.searchParams, "month", month))));
export const POST = route({ fresh: true, roles: BOOKS }, async (c) => {
  const b = await c.body(payrollBody);
  const r = tx(() => runPayroll(c.biz, c.staff, b));
  return json(r.entry, r.created ? 201 : 200);
});
