import { adminRoute } from "@/server/admin";
import { json, pathId } from "@/server/http";
import { reissue } from "@/server/onboarding";
export const POST = adminRoute(c => json(reissue(c.req, pathId(c))));
