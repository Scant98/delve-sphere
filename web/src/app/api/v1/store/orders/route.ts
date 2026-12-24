import { json } from "@/server/http";
import { storeRoute } from "@/server/store/customers";
import { orderBody, orderList, placeOrder } from "@/server/store/orders";

export const GET = storeRoute((c) => json({ orders: orderList(c.customer.id) }));
export const POST = storeRoute(async (c) => json({ order: placeOrder(c.customer, await c.body(orderBody)) }, 201));
