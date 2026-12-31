import type { NextConfig } from "next";
import { RELAY_ZONE } from "./src/lib/relay";
import { MOVED } from "./src/lib/site";

const prod = process.env.NODE_ENV === "production";

// Pages need inline scripts/styles (Next bootstrap, no nonce setup); API responses get a locked-down policy.
const pageCsp = [
  "default-src 'self'", "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:", "font-src 'self' data:", "connect-src 'self'", "object-src 'none'",
  "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");

// The till shows Google's map, and talks to the café's own relay when the internet is down. Google's own list: https://developers.google.com/maps/documentation/javascript/content-security-policy
const tillCsp = pageCsp.replace("script-src 'self'", "script-src 'self' https://maps.googleapis.com").replace("style-src 'self'", "style-src 'self' https://fonts.googleapis.com")
  .replace("img-src 'self'", "img-src 'self' https://*.googleapis.com https://*.gstatic.com").replace("font-src 'self'", "font-src 'self' https://fonts.gstatic.com")
  .replace("connect-src 'self'", `connect-src 'self' https://*.googleapis.com https://*.gstatic.com https://*.${RELAY_ZONE}:*`) + "; worker-src 'self' blob:";

const common = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(prod ? [{ key: "Strict-Transport-Security", value: "max-age=15552000" }] : []),
];

const nextConfig: NextConfig = {
  ...(process.env.DELVE_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  // Test runs use their own distDir so they never fight the dev server's lock.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  poweredByHeader: false,
  images: { qualities: [75, 90] },   // 90 is for pictures of the apps, which have small text
  // Dev only: LAN hosts (phones, the Android app) allowed to reach dev resources/HMR. Comma-separated, e.g. 192.168.1.20
  allowedDevOrigins: process.env.DEV_ORIGINS?.split(",").map((s) => s.trim()).filter(Boolean),
  experimental: {
    // Dev only: don't restore Turbopack's compile state from .next/dev/cache between `next dev` runs. When a dev server is
    // killed abruptly (low memory, Ctrl-C mid-write) the restored state can be inconsistent, and the browser then reloads
    // endlessly ("HMR hash mismatch"). A cold start costs a few seconds; production builds keep their cache.
    turbopackFileSystemCacheForDev: false,
  },
  // The POS pages merged into three: old links land on the section that took their place.
  async redirects() {
    return Object.entries(MOVED).map(([source, destination]) => ({ source, destination, permanent: true }));
  },
  async headers() {
    return [
      { source: "/pos-sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
      { source: "/downloads/:file*.apk", headers: [{ key: "Content-Type", value: "application/vnd.android.package-archive" }, { key: "Content-Disposition", value: "attachment" }] },
      { source: "/api/:path*", headers: [...common, { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" }] },
      // Google only accepts the map key from DELVE's own address, so the till, and nothing else, tells Google which site it is.
      { source: "/pos", headers: [...common.map((h) => (h.key === "Referrer-Policy" ? { ...h, value: "strict-origin-when-cross-origin" } : h)), ...(prod ? [{ key: "Content-Security-Policy", value: tillCsp }] : [])] },
      // The rider's page is the only one that may ask a phone where it is.
      { source: "/rider", headers: [...common.map((h) => (h.key === "Permissions-Policy" ? { ...h, value: h.value.replace("geolocation=()", "geolocation=(self)") } : h)), ...(prod ? [{ key: "Content-Security-Policy", value: pageCsp }] : [])] },
      { source: "/((?!api/|pos$|rider$).*)", headers: [...common, ...(prod ? [{ key: "Content-Security-Policy", value: pageCsp }] : [])] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
