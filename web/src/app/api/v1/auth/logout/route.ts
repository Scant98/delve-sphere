import { audit, bySession, inCustomer, registry } from "@/server/platform";
import { cookieHeader, sha256, tokenFrom } from "@/server/auth";
import { run } from "@/server/db";
import { checkOrigin, json, route } from "@/server/http";

export const POST = route({ public: true }, (c) => {
  checkOrigin(c.req);
  const t = tokenFrom(c.req);
  const hash = t && sha256(t.token);
  const customer = hash && bySession(hash);
  if (hash && customer) {
    inCustomer(customer, () => run("DELETE FROM sessions WHERE tokenHash = ?", hash));
    registry().prepare("DELETE FROM session_routes WHERE tokenHash=?").run(hash);
    audit(customer.id, "signed out");
  }
  return json({ ok: true }, 200, { "Set-Cookie": cookieHeader(null) });
});
