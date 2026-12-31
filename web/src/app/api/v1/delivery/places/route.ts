import { json, route } from "@/server/http";
import { places } from "@/server/riders";

export const GET = route({ roles: ["cashier", "manager", "owner"] }, (c) => json(places(c.biz)));
