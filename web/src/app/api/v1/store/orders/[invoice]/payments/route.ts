import { json } from "@/server/http";
import { storeRoute } from "@/server/store/customers";
import { claimBody, claimPayment, payOnline } from "@/server/store/orders";

/** "I have paid": bank, mobile money or cash. Staff check it before it counts. */
export const POST = storeRoute(async (c) => json({ order: claimPayment(c.customer, c.params.invoice, await c.body(claimBody)) }, 201));
/** Open the online payment page. */
export const PUT = storeRoute(async (c) => json({ url: await payOnline(c.customer, c.params.invoice) }));
