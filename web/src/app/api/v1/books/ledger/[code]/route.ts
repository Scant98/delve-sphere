import { json, route, BOOKS } from "@/server/http";
import { accountLedger } from "@/server/books/ledger";

export const GET = route({ roles: BOOKS }, (c) => json(accountLedger(c.biz, c.params.code, c.req.nextUrl.searchParams)));
