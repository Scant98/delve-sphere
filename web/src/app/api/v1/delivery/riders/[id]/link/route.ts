import { json, route, pathId } from "@/server/http";
import { tx } from "@/server/db";
import { newLink } from "@/server/riders";

export const POST = route({ roles: ["cashier", "manager", "owner"] }, (c) => { const id = pathId(c); return json(tx(() => newLink(c.biz, id)), 201); });
