import { json, route, BOOKS, BOOK_OWNERS } from "@/server/http";
import { readTx, tx } from "@/server/db";
import { month, q } from "@/server/books/ledger";
import { closeMonth, closeView, monthBody } from "@/server/books/close";

export const GET = route({ roles: BOOKS }, (c) => json(readTx(() => closeView(c.biz, q(c.req.nextUrl.searchParams, "month", month)))));
export const POST = route({ roles: BOOK_OWNERS }, async (c) => {
  const b = await c.body(monthBody);
  return json(tx(() => closeMonth(c.biz, c.staff, b)));
});
