import { json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { moneyBody, moneyView, postMoney } from "@/server/books/money";

export const GET = route({ roles: MANAGERS }, (c) => json(moneyView(c.biz)));
export const POST = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(moneyBody);
  const r = tx(() => postMoney(c.biz, c.staff, b));
  return json(r.entry, r.created ? 201 : 200);
});
