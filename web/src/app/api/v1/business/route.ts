import { json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { businessBody, patchBusiness } from "@/server/catalog";

export const PATCH = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(businessBody);
  return json(tx(() => patchBusiness(c.biz, b)));
});
