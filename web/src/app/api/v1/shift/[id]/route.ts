import { json, pathId, PAYERS, route } from "@/server/http";
import { tx } from "@/server/db";
import { answerBody, answerShift } from "@/server/shifts";

export const POST = route({ roles: PAYERS }, async (c) => {
  const id = pathId(c), b = await c.body(answerBody);
  return json(tx(() => answerShift(c.biz, c.staff, id, b)));
});
