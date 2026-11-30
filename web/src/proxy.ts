import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Optimistic redirect only: checks that a session cookie exists. Real auth is enforced by /api/v1.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("delve_session")) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/live", "/kitchen", "/orders/:path*", "/menu", "/tables", "/staff", "/reports", "/settings", "/statements", "/money", "/suppliers", "/stock", "/people", "/assets", "/tax", "/month-end", "/journal", "/books", "/receipt/:path*"],
};
