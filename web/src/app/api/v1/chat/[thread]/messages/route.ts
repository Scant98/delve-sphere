import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { messageBody, staffSays } from "@/server/connect";

export const POST = route({ roles: ["kitchen", "waiter", "cashier", "manager", "owner"] }, async (c) => { const b = await c.body(messageBody); return json(tx(() => staffSays(c.biz, c.staff, c.params.thread, b))); });
