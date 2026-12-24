import { readTx } from "@/server/db";
import { json, MANAGERS, route } from "@/server/http";
import { schedule } from "@/server/work";

export const GET = route({ roles: MANAGERS, fresh: true }, c => json(readTx(() => schedule(c.biz, c.staff))));
