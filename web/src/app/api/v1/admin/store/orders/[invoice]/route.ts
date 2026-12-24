import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { adminOrderPatch, order, refreshPayments, updateOrder } from "@/server/store/orders";

export const GET = adminRoute(async (c) => { order(c.params.invoice); await refreshPayments(c.params.invoice); return json({ order: order(c.params.invoice) }); });
export const PATCH = adminRoute(async (c) => json({ order: updateOrder(c.params.invoice, await c.body(adminOrderPatch)) }));
