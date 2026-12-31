import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { asGuest, guestView, patient } from "@/server/connect";
import { helpBody, guestHelp } from "@/server/desk";

export const POST = route({ public: true }, async (c) => { const b = await c.body(helpBody); return json(asGuest(c.req, (x) => tx(() => { patient(x); guestHelp(x, b); return guestView(x); }))); });
