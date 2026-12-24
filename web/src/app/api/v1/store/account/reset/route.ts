import { json } from "@/server/http";
import { forgotBody, requestReset, storeRoute } from "@/server/store/customers";

/** Same answer whether or not the account exists. */
export const POST = storeRoute(async (c) => { requestReset(c.req, await c.body(forgotBody)); return json({ ok: true }); }, true);
