import { adminRoute, paymentBody, recordPayment } from "@/server/admin";
import { json, pathId } from "@/server/http";

export const POST = adminRoute(async (c) => json(recordPayment(pathId(c), await c.body(paymentBody)), 201));
