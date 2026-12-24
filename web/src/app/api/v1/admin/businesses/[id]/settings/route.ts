import { adminRoute } from "@/server/admin";
import type { BizRow } from "@/server/auth";
import { businessBody, patchBusiness } from "@/server/catalog";
import { get, tx } from "@/server/db";
import { json, pathId } from "@/server/http";
import { audit } from "@/server/platform";

export const PATCH = adminRoute(async c => {
  const id = pathId(c);
  const body = await c.body(businessBody.strict().refine(b => Object.keys(b).length > 0));
  const business = tx(() => patchBusiness(get<BizRow>("SELECT * FROM businesses WHERE id=?", id)!, body));
  audit(id, "configured");
  return json(business);
});
