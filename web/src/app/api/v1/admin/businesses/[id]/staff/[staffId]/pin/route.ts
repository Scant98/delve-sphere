import { adminRoute, pinBody, resetPin } from "@/server/admin";
import { json, pathId } from "@/server/http";

export const POST = adminRoute(async (c) => {
  await resetPin(pathId(c), pathId(c, "staffId"), (await c.body(pinBody)).pin);
  return json({ ok: true });
});
