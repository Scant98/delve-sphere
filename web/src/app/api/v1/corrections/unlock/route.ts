import { z } from "zod";
import { json, OWNERS, recheck, route, toApi } from "@/server/http";
import { clientIp, confirmPin } from "@/server/auth";
import { tx } from "@/server/db";
import { unlock } from "@/server/corrections";

export const POST = route({ roles: OWNERS }, async (c) => {
  const b = await c.body(z.object({ pin: z.string().min(1).max(64) }));
  const r = await confirmPin(c, b.pin, clientIp(c.req));
  if (r === "busy") throw toApi(429, "rate_limited", "Too many tries at once. Wait a few seconds, then try again.", { "Retry-After": "3" });
  if (r === "wrong") throw toApi(403, "wrong_pin", "That PIN is not right.");
  recheck(c);
  return json(tx(() => unlock(c)));
});
