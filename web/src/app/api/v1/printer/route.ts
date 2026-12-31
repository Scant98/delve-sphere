import { json, route, SELLERS } from "@/server/http";
import { setStation, stationBody } from "@/server/printing";

export const PUT = route({ roles: [...SELLERS, "kitchen"] }, async (c) => json(setStation(c, await c.body(stationBody))));
