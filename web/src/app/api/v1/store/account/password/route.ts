import { json } from "@/server/http";
import { changePassword, customerCookie, passwordBody, resetBody, resetPassword, storeRoute } from "@/server/store/customers";

export const POST = storeRoute(async (c) => json({ ok: true }, 200, { "Set-Cookie": customerCookie(await changePassword(c.customer.id, await c.body(passwordBody))) }));
/** With the one-time link from our staff. */
export const PUT = storeRoute(async (c) => json({ ok: true }, 200, { "Set-Cookie": customerCookie(await resetPassword(await c.body(resetBody))) }), true);
