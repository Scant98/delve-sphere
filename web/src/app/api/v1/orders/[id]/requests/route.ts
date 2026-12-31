import { json, route, pathId } from "@/server/http";
import { tx } from "@/server/db";
import { askBody, askPayment } from "@/server/paymatch";

export const POST = route({ roles: ["cashier", "manager", "owner"] }, async (c) => { const id = pathId(c), b = await c.body(askBody), r = tx(() => askPayment(c.biz, c.staff, id, b)); return json(r.order, r.created ? 201 : 200); });
