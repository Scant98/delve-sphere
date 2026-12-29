import { adminRoute, removePayment } from "@/server/admin";
import { json, pathId } from "@/server/http";

export const DELETE = adminRoute((c) => json(removePayment(pathId(c), pathId(c, "payment"))));
