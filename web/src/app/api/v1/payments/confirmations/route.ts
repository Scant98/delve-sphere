import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { setConfirmations } from "@/server/paymatch";

export const PUT = route({ roles: ["owner"], fresh: true }, (c) => json(tx(() => setConfirmations(c.biz, true))));
export const DELETE = route({ roles: ["owner"], fresh: true }, (c) => json(tx(() => setConfirmations(c.biz, false))));
