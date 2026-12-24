import { json, route, BOOKS } from "@/server/http";
import { readTx } from "@/server/db";
import { view } from "@/server/attendance";

export const GET = route({ roles: BOOKS }, (c) => json(readTx(() => view(c.biz, c.req.nextUrl.searchParams))));
