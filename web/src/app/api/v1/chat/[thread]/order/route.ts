import { json, route, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { linkBody, showOrder } from "@/server/connect";

export const POST = route({ roles: SELLERS }, async (c) => { const b = await c.body(linkBody); return json(tx(() => showOrder(c.biz, c.staff, c.params.thread, b.orderId))); });
