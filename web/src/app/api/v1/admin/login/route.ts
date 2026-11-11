import { adminCookie, adminLogin, adminLoginBody, adminRoute } from "@/server/admin";
import { json } from "@/server/http";

export const POST = adminRoute(async (c) => {
  const { key } = await c.body(adminLoginBody);
  return json({ ok: true }, 200, { "Set-Cookie": adminCookie(adminLogin(key)) });
}, true);
