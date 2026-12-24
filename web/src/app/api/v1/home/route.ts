import { readTx } from "@/server/db";
import { json, route, BOOKS } from "@/server/http";
import { homeView } from "@/server/home";

export const GET = route({ roles: BOOKS }, (c) => json(readTx(() => homeView(c.biz, c.staff))));
