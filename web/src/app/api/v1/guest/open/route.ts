import { json, route } from "@/server/http";
import { openBody, openVisit } from "@/server/connect";

export const POST = route({ public: true }, async (c) => { const b = await c.body(openBody); return json(openVisit(c.req, b.link), 201); });
