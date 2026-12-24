import { json } from "@/server/http";
import { customerCookie, login, loginBody, logout, storeRoute } from "@/server/store/customers";

export const POST = storeRoute(async (c) => json({ ok: true }, 200, { "Set-Cookie": customerCookie(await login(c.req, await c.body(loginBody))) }), true);
export const DELETE = storeRoute((c) => { logout(c.req); return json({ ok: true }, 200, { "Set-Cookie": customerCookie(null) }); }, true);
