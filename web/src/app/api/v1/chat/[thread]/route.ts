import { json, route } from "@/server/http";
import { tx } from "@/server/db";
import { chat } from "@/server/connect";

/** `read=1`: somebody is looking at it, so the guest sees that it was seen. */
export const GET = route({ roles: ["kitchen", "waiter", "cashier", "manager", "owner"] }, (c) => { const read = c.req.nextUrl.searchParams.get("read") === "1"; return json(tx(() => chat(c.biz, c.staff, c.params.thread, read))); });
