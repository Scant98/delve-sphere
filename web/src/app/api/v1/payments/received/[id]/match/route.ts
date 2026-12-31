import { json, route, pathId } from "@/server/http";
import { tx } from "@/server/db";
import { matchBody, matchMoney } from "@/server/paymatch";

export const POST = route({ roles: ["cashier", "manager", "owner"] }, async (c) => { const id = pathId(c), b = await c.body(matchBody), r = tx(() => matchMoney(c.biz, c.staff, id, b.orderId)); return json(r.order, r.created ? 201 : 200); });
