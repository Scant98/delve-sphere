import { json } from "@/server/http";
import { storeRoute } from "@/server/store/customers";
import { cartBody, priceCart } from "@/server/store/orders";

export const POST = storeRoute(async (c) => json(priceCart(await c.body(cartBody))), true);
