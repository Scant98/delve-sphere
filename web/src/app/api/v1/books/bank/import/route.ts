import { json, route, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { importBody, importLines } from "@/server/books/bank";

export const POST = route({ roles: BOOKS }, async (c) => {
  const b = await c.body(importBody);
  return json(tx(() => importLines(c.biz, c.staff, b)));
});
