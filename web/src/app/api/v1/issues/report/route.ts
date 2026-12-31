import { json, route, MANAGERS } from "@/server/http";
import { deskReport } from "@/server/desk";

export const GET = route({ roles: MANAGERS }, (c) => json(deskReport(c.biz)));
