import { json, route, BOOKS } from "@/server/http";
import { summary } from "@/server/reports";

export const GET = route({ roles: BOOKS }, (c) => json(summary(c.biz, c.req.nextUrl.searchParams)));
