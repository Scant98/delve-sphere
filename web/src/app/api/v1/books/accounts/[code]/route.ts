import { json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { accountBody, putAccount } from "@/server/books/chart";

export const PUT = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(accountBody);
  const r = tx(() => putAccount(c.biz, c.params.code, b));
  return json(r.view, r.created ? 201 : 200);
});
