import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { createBusiness, provisionBody } from "@/server/provision";

export const POST = adminRoute(async (c) => {
  const { business, token } = await createBusiness(await c.body(provisionBody));
  return json({ business, token }, 201);
});
