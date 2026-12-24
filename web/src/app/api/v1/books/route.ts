import { json, route, BOOKS, BOOK_OWNERS } from "@/server/http";
import { tx } from "@/server/db";
import { info, patchSettings, settingsBody } from "@/server/books/ledger";

export const GET = route({ roles: BOOKS }, (c) => json(info(c.biz)));
export const PATCH = route({ roles: BOOK_OWNERS }, async (c) => {
  const b = await c.body(settingsBody);
  return json(tx(() => patchSettings(c.biz, b)));
});
