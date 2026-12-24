import { json, route, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { vatBody, declareVat } from "@/server/books/tax";

export const POST = route({ roles: BOOKS }, async (c) => {
  const b = await c.body(vatBody);
  const r = tx(() => declareVat(c.biz, c.staff, b));
  return json(r.entry, r.created ? 201 : 200);
});
