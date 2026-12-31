import { json, route, pathId } from "@/server/http";
import { tx } from "@/server/db";
import { cancelRequest } from "@/server/paymatch";

export const POST = route({ roles: ["cashier", "manager", "owner"] }, (c) => json(tx(() => cancelRequest(c.biz, pathId(c), pathId(c, "requestId"))).order));
