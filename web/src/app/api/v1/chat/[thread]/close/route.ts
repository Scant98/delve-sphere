import { json, route, SELLERS } from "@/server/http";
import { tx } from "@/server/db";
import { closeVisit } from "@/server/connect";

export const POST = route({ roles: SELLERS }, (c) => json(tx(() => closeVisit(c.biz, c.staff, c.params.thread))));
