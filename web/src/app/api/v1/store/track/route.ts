import { json } from "@/server/http";
import { storeRoute } from "@/server/store/customers";
import { track, trackBody } from "@/server/store/orders";

export const POST = storeRoute(async (c) => json({ tracking: track(c.req, await c.body(trackBody)) }), true);
