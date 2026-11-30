import { json, route, MANAGERS } from "@/server/http";
import { readTx } from "@/server/db";
import { month, q } from "@/server/books/ledger";
import { tax } from "@/server/books/tax";

export const GET = route({ roles: MANAGERS }, (c) => json(readTx(() => tax(c.biz, q(c.req.nextUrl.searchParams, "month", month)))));
