import { json, route, pathId, MANAGERS } from "@/server/http";
import { entry } from "@/server/books/ledger";

export const GET = route({ roles: MANAGERS }, (c) => json(entry(c.biz, pathId(c))));
