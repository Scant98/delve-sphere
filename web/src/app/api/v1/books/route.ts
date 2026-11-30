import { json, route, MANAGERS, OWNERS } from "@/server/http";
import { tx } from "@/server/db";
import { info, patchSettings, settingsBody } from "@/server/books/ledger";

export const GET = route({ roles: MANAGERS }, (c) => json(info(c.biz)));
export const PATCH = route({ roles: OWNERS }, async (c) => {
  const b = await c.body(settingsBody);
  return json(tx(() => patchSettings(c.biz, b)));
});
