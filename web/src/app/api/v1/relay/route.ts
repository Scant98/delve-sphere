import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { relayBody, setRelay } from "@/server/relay";

export const PUT = route({ roles: ["owner"] }, async (c) => { const b = await c.body(relayBody); return json(tx(() => setRelay(c.biz, b.url))); });
export const DELETE = route({ roles: ["owner"] }, (c) => json(tx(() => setRelay(c.biz, null))));
