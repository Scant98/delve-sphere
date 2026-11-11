import { get, shared } from "@/server/db";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";
export function GET() {
  try {
    get("SELECT 1");
    // EXPOSE_DEBUG is set by the test harness only: lets tests assert that closed SSE streams are released.
    return json({ ok: true, ...(process.env.EXPOSE_DEBUG === "1" ? { listeners: shared().listeners.size } : {}) });
  } catch { return json({ ok: false }, 503); }
}
