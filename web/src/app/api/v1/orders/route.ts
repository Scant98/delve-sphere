import { json, route, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { createOrder, createOrderBody, listOrders } from "@/server/orders";
import { parseTime } from "@/server/reports";

export const POST = route({ roles: SELLERS }, async (c) => {
  const b = await c.body(createOrderBody);
  const r = tx(() => createOrder(c.biz, c.staff, b));
  return json(r.order, r.created ? 201 : 200);
});

export const GET = route({}, (c) => json(listOrders(c.biz, c.staff, c.req.nextUrl.searchParams, parseTime)));
