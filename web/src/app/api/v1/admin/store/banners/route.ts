import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";
import { bannerBody, banners, createBanner } from "@/server/store/catalog";

export const GET = adminRoute(() => json({ banners: banners(undefined, true) }));
export const POST = adminRoute(async (c) => json({ banner: createBanner(await c.body(bannerBody)) }, 201));
