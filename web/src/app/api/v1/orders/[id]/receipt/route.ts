import { json, route, pathId } from "@/server/http";
import { receipt } from "@/server/orders";

export const GET = route({}, (c) => json(receipt(c.biz, pathId(c))));
