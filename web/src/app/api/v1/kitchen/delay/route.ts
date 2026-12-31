import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { delayBody, setDelay } from "@/server/pulse";

export const PUT = route({ roles: ["kitchen", "manager", "owner"] }, async (c) => { const b = await c.body(delayBody); return json(tx(() => setDelay(c.biz, c.staff, b))); });
