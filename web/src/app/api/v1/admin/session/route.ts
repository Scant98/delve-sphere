import { adminRoute } from "@/server/admin";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";
/** 200 while the admin cookie is good. The console asks this before it shows anything. */
export const GET = adminRoute(() => json({ ok: true }));
