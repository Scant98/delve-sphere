import { json, route, MANAGERS } from "@/server/http";
import { links } from "@/server/connect";

export const GET = route({ roles: MANAGERS }, (c) => json(links(c.biz)));
