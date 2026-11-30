import { json, route, MANAGERS } from "@/server/http";
import { people } from "@/server/books/people";

export const GET = route({ roles: MANAGERS }, (c) => json(people(c.biz)));
