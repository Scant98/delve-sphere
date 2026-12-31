import { json, route, pathId, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { promiseBody, setPromise } from "@/server/pulse";

export const POST = route({ roles: SELLERS }, async (c) => { const id = pathId(c), b = await c.body(promiseBody); return json(tx(() => setPromise(c.biz, c.staff, id, b)).order); });
