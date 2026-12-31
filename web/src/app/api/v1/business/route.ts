import { forbidden, json, route, MANAGERS } from "@/server/http";
import { tx } from "@/server/db";
import { businessBody, patchBusiness } from "@/server/catalog";

export const PATCH = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(businessBody);
  if (b.kitchenScreen !== undefined && c.staff.role !== "owner") throw forbidden("Only the owner can change the kitchen screen");
  return json(tx(() => patchBusiness(c.biz, b)));
});
