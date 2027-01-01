import { BOOKS, json, route, unprocessable } from "@/server/http";
import { parseTime } from "@/server/reports";
import { closesBetween } from "@/server/shifts";
import { DAY, eatDate } from "@/server/time";

export const GET = route({ roles: BOOKS }, (c) => {
  const q = c.req.nextUrl.searchParams, day = q.get("from") || eatDate(Date.now()), from = parseTime(day, false), to = parseTime(q.get("to") || day, true);
  if (to <= from || to - from > 93 * DAY) throw unprocessable("the range is 1 to 93 days");
  return json(closesBetween(c.biz, from, to));
});
