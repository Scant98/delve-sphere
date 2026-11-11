import { cookieHeader, sha256, tokenFrom } from "@/server/auth";
import { run } from "@/server/db";
import { json, route } from "@/server/http";

export const POST = route({ public: true }, (c) => {
  const t = tokenFrom(c.req);
  if (t) run("DELETE FROM sessions WHERE tokenHash = ?", sha256(t.token));
  return json({ ok: true }, 200, { "Set-Cookie": cookieHeader(null) });
});
