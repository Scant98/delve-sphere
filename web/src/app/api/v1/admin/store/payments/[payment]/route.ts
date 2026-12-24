import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { decideBody, decidePayment } from "@/server/store/orders";

export const PATCH = adminRoute(async (c) => json({ order: decidePayment(c.params.payment, await c.body(decideBody)) }));
