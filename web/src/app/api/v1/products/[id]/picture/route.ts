import { json, MANAGERS, pathId, recheck, route } from "@/server/http";
import { tx } from "@/server/db";
import { getPicture, setPicture } from "@/server/catalog";
import { readDishPicture } from "@/server/picture";

/** Any signed-in member of the business. With the current version in `v` the browser may keep it for good. */
export const GET = route({}, (c) => {
  const q = c.req.nextUrl.searchParams, p = getPicture(c.biz, pathId(c), q.get("size") === "small");
  return new Response(new Uint8Array(p.data), { headers: { "Content-Type": "image/webp", "Cache-Control": q.get("v") === p.picture ? "private, max-age=31536000, immutable" : "private, no-cache" } });
});

/** The body is the picture file itself. */
export const PUT = route({ roles: MANAGERS }, async (c) => {
  const id = pathId(c), pic = await readDishPicture(c.req);
  recheck(c);   // a slow upload can outlive the session
  return json(tx(() => setPicture(c.biz, id, pic)));
});

export const DELETE = route({ roles: MANAGERS }, (c) => {
  const id = pathId(c);
  return json(tx(() => setPicture(c.biz, id, null)));
});
