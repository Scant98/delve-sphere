import { json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { assetBody, addAsset, assets } from "@/server/books/assets";
import { month, q } from "@/server/books/ledger";

export const GET = route({ roles: MANAGERS }, (c) => json(assets(c.biz, q(c.req.nextUrl.searchParams, "month", month))));
export const POST = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(assetBody);
  const r = tx(() => addAsset(c.biz, c.staff, b));
  return json(r.view, r.created ? 201 : 200);
});
