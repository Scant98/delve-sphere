import { json, route, BOOKS } from "@/server/http";
import { people } from "@/server/books/people";

export const GET = route({ fresh: true, roles: BOOKS }, (c) => json(people(c.biz)));
