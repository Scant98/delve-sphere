import { json, route, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { acceptBody, acceptDraft } from "@/server/connect";

export const POST = route({ roles: SELLERS }, async (c) => { const b = await c.body(acceptBody), r = tx(() => acceptDraft(c.biz, c.staff, c.params.thread, b)); return json(r.order, r.created ? 201 : 200); });
