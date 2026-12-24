import { z } from "zod";
import { clientIp, cookieHeader, login } from "@/server/auth";
import { checkOrigin, json, route, toApi } from "@/server/http";
import { toBusiness, toStaff } from "@/server/views";

const body = z.object({ clockOnly: z.boolean().optional(), businessCode: z.string().trim().min(1).max(20), username: z.string().trim().min(1).max(64), pin: z.string().min(1).max(64) });

export const POST = route({ public: true }, async (c) => {
  checkOrigin(c.req);
  const b = await c.body(body);
  const r = await login(b.businessCode, b.username, b.pin, clientIp(c.req), Date.now(), b.clockOnly);
  if (!r.ok && r.limited) throw toApi(429, "rate_limited", "Too many failed attempts. Try again later.", { "Retry-After": String(r.retryAfter) });
  if (!r.ok && r.suspended) throw toApi(403, "suspended", "This business is suspended. Contact DELVE support.");
  if (!r.ok) throw toApi(401, "unauthorized", "Invalid credentials");
  return json({ token: r.token, staff: toStaff(r.staff), business: toBusiness(r.biz) }, 200, { "Set-Cookie": cookieHeader(r.token, b.clockOnly) });
});
