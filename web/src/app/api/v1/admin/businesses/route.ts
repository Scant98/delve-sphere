import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { onboard, onboardingBody } from "@/server/onboarding";

export const POST = adminRoute(async c => json(await onboard(c.req, await c.body(onboardingBody)), 201));
