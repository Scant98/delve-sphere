import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { asGuest, billBody, guestBill } from "@/server/connect";

export const POST = route({ public: true }, async (c) => { const b = await c.body(billBody); return json(asGuest(c.req, (x) => tx(() => guestBill(x, b)))); });
