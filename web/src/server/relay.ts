// The café's local relay (relay/README.md). The server only keeps its address and signs passes; orders never come back from the relay to here.
import { createHmac, randomBytes } from "node:crypto";
import { z } from "zod";
import { isRelayUrl } from "../lib/relay.ts";
import type { Business, RelayPass } from "../lib/types.ts";
import type { BizRow, StaffRow } from "./auth.ts";
import { emit, get, run } from "./db.ts";
import { toBusiness } from "./views.ts";

/** Long enough for a weekend without internet. A new key ends every pass at once. */
export const PASS_MS = 3 * 86_400_000;
export const relayBody = z.object({ url: z.string().trim().max(200).transform((s) => s.replace(/\/$/, "").toLowerCase()).refine((s) => isRelayUrl(s, process.env.NODE_ENV !== "production"), "not a relay address") });
interface Kept { url: string; v: number; secret: string }
const kept = (id: string) => { const r = get<{ relay: string | null }>("SELECT relay FROM businesses WHERE id = ?", id)?.relay; return r ? JSON.parse(r) as Kept : null; };

/** Saves the address and makes a new key, shown once. `null` turns the relay off. */
export function setRelay(biz: BizRow, url: string | null, now = Date.now()): { business: Business; secret?: string } {
  const secret = randomBytes(32).toString("base64url");
  run("UPDATE businesses SET relay = ? WHERE id = ?", url && JSON.stringify({ url, v: now, secret } satisfies Kept), biz.id);
  const business = toBusiness(get("SELECT * FROM businesses WHERE id = ?", biz.id)!);
  emit(biz.id, "business", biz.id, business);
  return { business, ...(url ? { secret } : {}) };
}

export function relayPass(biz: BizRow, s: StaffRow, now: number): RelayPass | undefined {
  const r = kept(biz.id);
  if (!r || s.role === "accountant") return undefined;
  const body = Buffer.from(JSON.stringify({ staff: s.id, name: s.name, role: s.role, exp: now + PASS_MS })).toString("base64url");
  return { url: r.url, v: r.v, token: `${body}.${createHmac("sha256", r.secret).update(body).digest("base64url")}` };
}
