import { json, route, MANAGERS } from "@/server/http";
import { stockView } from "@/server/books/stock";

export const GET = route({ roles: MANAGERS }, (c) => json(stockView(c.biz, c.req.nextUrl.searchParams)));
