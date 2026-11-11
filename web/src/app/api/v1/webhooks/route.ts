import { json, route, MANAGERS } from "@/server/http";
import { createWebhook, listWebhooks, webhookBody } from "@/server/hooks";

export const GET = route({ roles: MANAGERS }, (c) => json(listWebhooks(c.biz)));
export const POST = route({ roles: MANAGERS }, async (c) => json(await createWebhook(c.biz, await c.body(webhookBody)), 201));
