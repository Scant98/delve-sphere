import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { deleteProduct, productPatch, updateProduct } from "@/server/store/catalog";

export const PATCH = adminRoute(async (c) => json({ product: updateProduct(c.params.product, await c.body(productPatch)) }));
export const DELETE = adminRoute((c) => { deleteProduct(c.params.product); return json({ ok: true }); });
