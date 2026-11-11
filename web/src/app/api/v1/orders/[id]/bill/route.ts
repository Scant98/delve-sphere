import { json, route, pathId, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { billOrder } from "@/server/orders";

export const POST = route({ roles: SELLERS }, (c) => json(tx(() => billOrder(c.biz, pathId(c))).order));
