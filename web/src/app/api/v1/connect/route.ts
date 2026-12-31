import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { connectBody, setConnect } from "@/server/connect";

export const PUT = route({ roles: ["owner"] }, async (c) => { const b = await c.body(connectBody); return json(tx(() => setConnect(c.biz, b))); });
export const DELETE = route({ roles: ["owner"] }, (c) => json(tx(() => setConnect(c.biz, null))));
