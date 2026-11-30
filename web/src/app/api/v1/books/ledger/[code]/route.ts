import { json, route, MANAGERS } from "@/server/http";
import { accountLedger } from "@/server/books/ledger";

export const GET = route({ roles: MANAGERS }, (c) => json(accountLedger(c.biz, c.params.code, c.req.nextUrl.searchParams)));
