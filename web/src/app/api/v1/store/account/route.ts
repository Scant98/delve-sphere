import { json } from "@/server/http";
import { customerCookie, profileBody, register, registerBody, saveProfile, storeRoute } from "@/server/store/customers";

export const GET = storeRoute((c) => json({ customer: c.customer ?? null }), true);
export const POST = storeRoute(async (c) => json({ ok: true }, 201, { "Set-Cookie": customerCookie(await register(c.req, await c.body(registerBody))) }), true);
export const PATCH = storeRoute(async (c) => json({ customer: saveProfile(c.customer.id, await c.body(profileBody)) }));
