import { json, OWNERS, route } from "@/server/http";
import { readTx } from "@/server/db";
import { correctionsDay, mustBeUnlocked } from "@/server/corrections";
import { eatDate } from "@/server/time";

export const GET = route({ roles: OWNERS }, (c) => {
  mustBeUnlocked(c);
  return json(readTx(() => correctionsDay(c.biz, c.req.nextUrl.searchParams.get("day") || eatDate(Date.now()))));
});
