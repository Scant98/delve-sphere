import { json, route, MANAGERS } from "@/server/http";
import { pulseReport } from "@/server/pulse";

export const GET = route({ roles: MANAGERS }, (c) => json(pulseReport(c.biz)));
