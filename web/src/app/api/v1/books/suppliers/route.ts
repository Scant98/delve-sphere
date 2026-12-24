import { json, route, BOOKS } from "@/server/http";
import { suppliersView } from "@/server/books/suppliers";

export const GET = route({ roles: BOOKS }, (c) => json(suppliersView(c.biz)));
