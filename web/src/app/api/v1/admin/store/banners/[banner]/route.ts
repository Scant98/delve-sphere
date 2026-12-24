import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { bannerPatch, deleteBanner, readPicture, setBannerPicture, updateBanner } from "@/server/store/catalog";

export const PATCH = adminRoute(async (c) => json({ banner: updateBanner(c.params.banner, await c.body(bannerPatch)) }));
export const DELETE = adminRoute((c) => { deleteBanner(c.params.banner); return json({ ok: true }); });
/** Body: the image file itself. Replaces the card's own picture. */
export const PUT = adminRoute(async (c) => json({ banner: setBannerPicture(c.params.banner, await readPicture(c.req)) }));
