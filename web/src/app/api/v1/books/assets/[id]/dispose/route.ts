import { json, route, pathId, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { disposeAsset, disposeBody } from "@/server/books/assets";

export const POST = route({ roles: MANAGERS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(disposeBody);
  const r = tx(() => disposeAsset(c.biz, c.staff, id, b));
  return json(r.view, r.created ? 201 : 200);
});
