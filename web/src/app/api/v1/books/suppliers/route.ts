import { json, route, MANAGERS } from "@/server/http";
import { suppliersView } from "@/server/books/suppliers";

export const GET = route({ roles: MANAGERS }, (c) => json(suppliersView(c.biz)));
