import { json, route } from "@/server/http";
import { notified } from "@/server/store/orders";

// Pesapal's payment notification. It carries no result and is not trusted: we ask Pesapal ourselves, then answer in the form it expects.
export const GET = route({ public: true }, async (c) => {
  const q = c.req.nextUrl.searchParams, trackingId = (q.get("OrderTrackingId") ?? "").slice(0, 100);
  const status = await notified(trackingId).then((known) => (known ? 200 : 500), (e) => { console.error("[store] payment notification:", (e as Error).message); return 500; });
  return json({ orderNotificationType: q.get("OrderNotificationType"), orderTrackingId: trackingId, orderMerchantReference: q.get("OrderMerchantReference"), status });
});
