import { json, route, pathId, SELLERS } from "@/server/http";
import { take, takeBody } from "@/server/printing";

export const POST = route({ roles: [...SELLERS, "kitchen"] }, async (c) => { const b = await c.body(takeBody); return json(take(c, pathId(c), b.device)); });
