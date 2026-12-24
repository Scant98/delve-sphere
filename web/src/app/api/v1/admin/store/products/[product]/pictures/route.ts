import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { addProductPicture, adminProduct, readPicture } from "@/server/store/catalog";

/** Body: the image file itself. ?main=1 puts it first. */
export const POST = adminRoute(async (c) => {
  adminProduct(c.params.product);
  return json({ product: addProductPicture(c.params.product, await readPicture(c.req), c.req.nextUrl.searchParams.get("main") === "1") }, 201);
});
