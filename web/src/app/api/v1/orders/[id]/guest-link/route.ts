import { json, route, pathId, SELLERS } from "@/server/http";
import { orderLink } from "@/server/connect";

export const POST = route({ roles: SELLERS }, (c) => json(orderLink(c.biz, pathId(c))));
