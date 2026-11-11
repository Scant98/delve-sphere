import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { deleteWebhook } from "@/server/hooks";

export const DELETE = route({ roles: MANAGERS }, (c) => {
  const id = pathId(c);
  tx(() => deleteWebhook(c.biz, id));
  return json({ ok: true });
});
