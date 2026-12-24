import { adminRoute, activity } from "@/server/admin";
import { json, pathId } from "@/server/http";
export const GET = adminRoute(c => json(activity(pathId(c))));
