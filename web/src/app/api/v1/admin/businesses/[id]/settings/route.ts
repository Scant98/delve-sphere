import { adminRoute } from "@/server/admin";
import type { BizRow } from "@/server/auth";
import { businessBody, patchBusiness } from "@/server/catalog";
import { get, tx } from "@/server/db";
import { json, pathId } from "@/server/http";
import { audit } from "@/server/platform";

export const PATCH = adminRoute(async c => {
  const id = pathId(c);
  // The kitchen screen is the owner's choice only, so the platform console cannot set it.
  const body = await c.body(businessBody.omit({ kitchenScreen: true }).strict().refine(b => Object.keys(b).length > 0));
  const business = tx(() => patchBusiness(get<BizRow>("SELECT * FROM businesses WHERE id=?", id)!, body));
  audit(id, "configured");
  return json(business);
});
