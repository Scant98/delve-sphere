import { json, route } from "@/server/http";
import { cursor, eventStream, eventsJson } from "@/server/events";

export const dynamic = "force-dynamic";
export const GET = route({}, (c) => {
  const since = cursor(c.req);
  const wantsJson = c.req.nextUrl.searchParams.get("format") === "json" || (c.req.headers.get("accept") ?? "").includes("application/json");
  return wantsJson ? json(eventsJson(c, since)) : eventStream(c, since, c.req.signal);
});
