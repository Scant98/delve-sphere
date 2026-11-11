import { adminCookie, adminLogout, adminRoute } from "@/server/admin";
import { json } from "@/server/http";

export const POST = adminRoute((c) => {
  adminLogout(c.req);
  return json({ ok: true }, 200, { "Set-Cookie": adminCookie(null) });
}, true);
