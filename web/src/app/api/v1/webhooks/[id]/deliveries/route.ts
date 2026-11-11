import { json, route, pathId, MANAGERS } from "@/server/http";
import { deliveries } from "@/server/hooks";

export const GET = route({ roles: MANAGERS }, (c) => json(deliveries(c.biz, pathId(c))));
