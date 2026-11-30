import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { deleteAsset } from "@/server/books/assets";

export const DELETE = route({ roles: MANAGERS }, (c) => {
  const id = pathId(c);
  tx(() => deleteAsset(c.biz, id));
  return json({ ok: true });
});
