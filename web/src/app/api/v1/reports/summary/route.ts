import { json, route, MANAGERS } from "@/server/http";
import { summary } from "@/server/reports";

export const GET = route({ roles: MANAGERS }, (c) => json(summary(c.biz, c.req.nextUrl.searchParams)));
