import { json, route, BOOKS } from "@/server/http";
import { readTx } from "@/server/db";
import { statements } from "@/server/books/statements";

export const GET = route({ roles: BOOKS }, (c) => json(readTx(() => statements(c.biz, c.req.nextUrl.searchParams))));
