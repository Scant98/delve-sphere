import { json, route, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { declineBody, declineDraft } from "@/server/connect";

export const POST = route({ roles: SELLERS }, async (c) => { const b = await c.body(declineBody); return json(tx(() => declineDraft(c.biz, c.staff, c.params.thread, b))); });
