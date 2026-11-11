import { json, route } from "@/server/http";
import { snapshot } from "@/server/events";

export const GET = route({}, (c) => json(snapshot(c)));
