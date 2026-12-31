import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { dismissBody, dismissMoney } from "@/server/paymatch";

export const POST = route({ roles: MANAGERS }, async (c) => { const id = pathId(c), b = await c.body(dismissBody); return json(tx(() => dismissMoney(c.biz, c.staff, id, b.note))); });
