import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { asGuest, guestOrderBody, guestOrder } from "@/server/connect";

export const POST = route({ public: true }, async (c) => { const b = await c.body(guestOrderBody); return json(asGuest(c.req, (x) => tx(() => guestOrder(x, b)))); });
