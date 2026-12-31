import { json, route, MANAGERS } from "@/server/http";
import { currentSeq, tx } from "@/server/db";
import { layoutBody, putLayout } from "@/server/catalog";

export const PUT = route({ roles: MANAGERS }, async (c) => {
  const b = await c.body(layoutBody);
  // `seq` lets the page keep showing what it saved until its own change stream has caught up.
  return json(tx(() => ({ tables: putLayout(c.biz, b), seq: currentSeq() })));
});
