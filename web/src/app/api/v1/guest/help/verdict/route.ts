import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { asGuest, guestView } from "@/server/connect";
import { verdictBody, guestVerdict } from "@/server/desk";

export const POST = route({ public: true }, async (c) => { const b = await c.body(verdictBody); return json(asGuest(c.req, (x) => tx(() => { guestVerdict(x, b); return guestView(x); }))); });
