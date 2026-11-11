import { get, run } from "@/server/db";
import { safeEqual } from "@/server/auth";
import { json, route, toApi } from "@/server/http";
import { createBusiness, provisionBody } from "@/server/provision";

const WINDOW = 15 * 60_000;

export const POST = route({ public: true }, async (c) => {
  const want = process.env.PROVISION_KEY;
  if (!want) throw toApi(403, "forbidden", "Provisioning is disabled (PROVISION_KEY is not set)");
  const now = Date.now();
  if (get<{ n: number }>("SELECT COUNT(*) n FROM login_failures WHERE key = 'provision' AND at > ?", now - WINDOW)!.n >= 20)
    throw toApi(429, "rate_limited", "Too many failed attempts", { "Retry-After": "900" });
  if (!safeEqual(c.req.headers.get("x-provision-key") ?? "", want)) {
    run("INSERT INTO login_failures (key, at) VALUES ('provision', ?)", now);
    throw toApi(403, "forbidden", "Invalid provision key");
  }
  const b = await c.body(provisionBody);
  const { business, token } = await createBusiness(b);
  return json({ business, token }, 201);
});
