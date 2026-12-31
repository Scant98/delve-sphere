import { json, route, pathId, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { solve, solveBody } from "@/server/desk";

export const POST = route({ roles: SELLERS }, async (c) => { const id = pathId(c), b = await c.body(solveBody); return json(tx(() => solve(c.biz, c.staff, id, b))); });
