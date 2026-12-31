import { json, route, pathId, SELLERS } from "@/server/http";
import { queued, takeBody } from "@/server/printing";

export const POST = route({ roles: [...SELLERS, "kitchen"] }, async (c) => { const b = await c.body(takeBody); return json(queued(c, pathId(c), b.device)); });
