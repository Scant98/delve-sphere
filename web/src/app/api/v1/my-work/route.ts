import { readTx, tx } from "@/server/db";
import { json, route } from "@/server/http";
import { contactBody, editContact, myWork } from "@/server/work";

export const GET = route({ fresh: true }, c => json(readTx(() => ({
  ...myWork(c.biz, c.staff), remainingMs: Math.max(0, c.freshUntil - Date.now()),
}))));
export const PATCH = route({ fresh: true }, async c => {
  const body = await c.body(contactBody);
  return json(tx(() => editContact(c.biz, c.staff, body)));
});
