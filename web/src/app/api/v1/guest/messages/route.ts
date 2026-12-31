import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { asGuest, messageBody, guestSays } from "@/server/connect";

export const POST = route({ public: true }, async (c) => { const b = await c.body(messageBody); return json(asGuest(c.req, (x) => tx(() => guestSays(x, b)))); });
