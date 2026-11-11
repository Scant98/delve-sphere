import { json, route } from "@/server/http";
import { toBusiness, toStaff } from "@/server/views";

export const GET = route({}, (c) => json({ staff: toStaff(c.staff), business: toBusiness(c.biz) }));
