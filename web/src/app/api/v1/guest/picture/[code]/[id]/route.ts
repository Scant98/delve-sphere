import { route, pathId } from "@/server/http";
import { guestPicture } from "@/server/connect";

// An <img> cannot send a key. The menu and its photographs are what the café shows everybody.
export const GET = route({ public: true }, (c) => new Response(new Uint8Array(guestPicture(c.req, c.params.code, pathId(c), c.req.nextUrl.searchParams.get("size") === "large")), { headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=86400" } }));
