import { json, route, MANAGERS } from "@/server/http";
import { readTx } from "@/server/db";
import { statements } from "@/server/books/statements";

export const GET = route({ roles: MANAGERS }, (c) => json(readTx(() => statements(c.biz, c.req.nextUrl.searchParams))));
