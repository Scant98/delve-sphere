import { json, route, BOOKS } from "@/server/http";
import { stockView } from "@/server/books/stock";

export const GET = route({ roles: BOOKS }, (c) => json(stockView(c.biz, c.req.nextUrl.searchParams)));
