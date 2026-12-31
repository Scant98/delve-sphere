import { json, route, pathId, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { giveTo, ownerBody } from "@/server/desk";

export const POST = route({ roles: SELLERS }, async (c) => { const id = pathId(c), b = await c.body(ownerBody); return json(tx(() => giveTo(c.biz, c.staff, id, b.staffId))); });
