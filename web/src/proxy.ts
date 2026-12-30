import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isCataloguePage, SITE_PATHS } from "./lib/site";

// Back-office pages: optimistic redirect to /login when there is no session cookie. Real auth is enforced by /api/v1.
const APP = /^\/(my-work|schedule|home|live|kitchen|orders|menu|tables|staff|reports|settings|statements|money|bank|suppliers|stock|people|attendance|assets|apps|tax|month-end|journal|books|receipt)(\/|$)/;

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // SITE_ONLY=1 (public website preview): only the marketing pages and their assets are served; the POS is switched off.
  if (process.env.SITE_ONLY === "1") {
    const page = path.length > 1 ? path.replace(/\/$/, "") : path;
    if (SITE_PATHS.includes(page) || isCataloguePage(page)) return NextResponse.next();
    if (path.startsWith("/api/")) return NextResponse.json({ error: { code: "not_found", message: "Not available on this site" } }, { status: 404 });
    return NextResponse.redirect(new URL("/", request.url));
  }
  if (APP.test(path) && !request.cookies.has("delve_session")) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", path);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Everything except build output and static files (images, icons, 3D models and pictures) under public/.
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|webp|jpg|jpeg|svg|ico|txt|xml|mp4|gz|bin|apk|webmanifest)$).*)"],
};
