import { json, route, pathId, BOOKS } from "@/server/http";
import { tx } from "@/server/db";
import { deleteAsset } from "@/server/books/assets";

export const DELETE = route({ roles: BOOKS }, (c) => {
  const id = pathId(c);
  tx(() => deleteAsset(c.biz, id));
  return json({ ok: true });
});
