import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { bulkPrice, pricingBody } from "@/server/store/catalog";

export const POST = adminRoute(async (c) => json(bulkPrice(await c.body(pricingBody))));
