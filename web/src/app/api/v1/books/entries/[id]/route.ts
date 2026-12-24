import { json, route, pathId, BOOKS } from "@/server/http";
import { entry } from "@/server/books/ledger";

export const GET = route({ roles: BOOKS }, (c) => json(entry(c.biz, pathId(c))));
