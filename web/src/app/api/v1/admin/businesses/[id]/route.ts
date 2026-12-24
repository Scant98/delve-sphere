import { adminRoute, businessDetail, updateLifecycle, lifecycleBody } from "@/server/admin";
import { readTx } from "@/server/db";
import { json, pathId } from "@/server/http";

export const GET = adminRoute((c) => { const id = pathId(c); return json(readTx(() => businessDetail(id))); });

export const PATCH = adminRoute(async (c) => {
  const id = pathId(c);
  return json(updateLifecycle(id, await c.body(lifecycleBody)));
});
