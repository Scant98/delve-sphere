import { checkOrigin, json, route } from "@/server/http";
import { activate, activateBody } from "@/server/onboarding";

export const POST = route({ public: true }, async c => {
  checkOrigin(c.req);
  return json(await activate(await c.body(activateBody)));
});
