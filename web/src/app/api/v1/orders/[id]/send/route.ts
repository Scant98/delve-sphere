import { json, route, pathId, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { sendOrder } from "@/server/orders";

export const POST = route({ roles: SELLERS }, (c) => json(tx(() => sendOrder(c.biz, pathId(c))).order));
