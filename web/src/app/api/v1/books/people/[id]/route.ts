import { json, route, pathId, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { employeeBody, putEmployee } from "@/server/books/people";

export const PUT = route({ fresh: true, roles: BOOKS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(employeeBody);
  const r = tx(() => putEmployee(c.biz, id, b));
  return json(r.view, r.created ? 201 : 200);
});
