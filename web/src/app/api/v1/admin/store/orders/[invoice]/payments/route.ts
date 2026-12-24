import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { recordBody, recordPayment } from "@/server/store/orders";

export const POST = adminRoute(async (c) => json({ order: recordPayment(c.params.invoice, await c.body(recordBody)) }, 201));
