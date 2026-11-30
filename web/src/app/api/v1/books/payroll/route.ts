import { json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { payrollBody, runPayroll, payroll } from "@/server/books/people";
import { month, q } from "@/server/books/ledger";

export const GET = route({ roles: MANAGERS }, (c) => json(payroll(c.biz, q(c.req.nextUrl.searchParams, "month", month))));
export const POST = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(payrollBody);
  const r = tx(() => runPayroll(c.biz, c.staff, b));
  return json(r.entry, r.created ? 201 : 200);
});
