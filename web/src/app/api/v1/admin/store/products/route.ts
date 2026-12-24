import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { adminProducts, createProduct, newProductBody } from "@/server/store/catalog";

export const GET = adminRoute(() => json({ products: adminProducts() }));
export const POST = adminRoute(async (c) => json({ product: createProduct(await c.body(newProductBody)) }, 201));
