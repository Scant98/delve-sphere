import { json, route, pathId, SELLERS } from "@/server/http";
import { ask, askBody } from "@/server/printing";

export const POST = route({ roles: SELLERS }, async (c) => { const b = await c.body(askBody); return json(ask(c, pathId(c), b), 202); });
