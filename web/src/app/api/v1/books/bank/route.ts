import { json, route, BOOKS } from "@/server/http";
import { bankView } from "@/server/books/bank";

export const GET = route({ roles: BOOKS }, (c) => json(bankView(c.biz, c.req.nextUrl.searchParams.get("account")?.slice(0, 10) || undefined)));
