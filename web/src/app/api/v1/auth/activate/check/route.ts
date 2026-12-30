import { checkOrigin, json, route } from "@/server/http";
import { checkActivation, checkBody } from "@/server/onboarding";

export const POST = route({ public: true }, async c => {
  checkOrigin(c.req);
  return json(checkActivation(await c.body(checkBody)));
});
