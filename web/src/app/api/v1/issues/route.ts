import { json, route, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { deskView, logBody, logIssue } from "@/server/desk";

export const GET = route({ roles: SELLERS }, (c) => json(deskView(c.biz)));
export const POST = route({ roles: SELLERS }, async (c) => { const b = await c.body(logBody); return json(tx(() => logIssue(c.biz, c.staff, b)), 201); });
