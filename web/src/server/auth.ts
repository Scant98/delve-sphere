import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { all, get, run } from "./db.ts";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, o: { N: number; r: number; p: number }) => Promise<Buffer>;

export interface StaffRow { id: string; businessId: string; name: string; username: string; role: "owner" | "manager" | "cashier" | "waiter" | "kitchen"; active: number }
export type BizRow = Record<string, unknown> & { id: string; vertical: "restaurant" | "retail"; vatRatePercent: number; name: string };
export interface Auth { staff: StaffRow; biz: BizRow; tokenHash: string; via: "cookie" | "bearer" }

export const SESSION_MS = 30 * 24 * 3600_000;
export const COOKIE = "delve_session";
const PARAMS = { N: 16384, r: 8, p: 1 };
export const pinSchema = z.string().regex(/^\d{4,8}$/, "PIN must be 4-8 digits");

export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const h = await scrypt(pin, salt, 32, PARAMS);
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString("base64")}$${h.toString("base64")}`;
}
export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [alg, N, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt") return false;
  const want = Buffer.from(hash, "base64");
  const got = await scrypt(pin, Buffer.from(salt, "base64"), want.length, { N: +N, r: +r, p: +p });
  return timingSafeEqual(got, want);
}
let dummy: Promise<string> | undefined;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export function safeEqual(a: string, b: string) {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

export function createSession(staffId: string, businessId: string, now = Date.now()): string {
  const token = randomBytes(32).toString("base64url");
  run("INSERT INTO sessions (tokenHash, staffId, businessId, createdAt, expiresAt) VALUES (?,?,?,?,?)", sha256(token), staffId, businessId, now, now + SESSION_MS);
  run("DELETE FROM sessions WHERE expiresAt < ?", now);
  return token;
}

export function revokeSessions(staffId: string, exceptHash?: string) {
  run("DELETE FROM sessions WHERE staffId = ? AND tokenHash != ?", staffId, exceptHash ?? "");
}

export function tokenFrom(req: Request): { token: string; via: Auth["via"] } | null {
  const h = req.headers.get("authorization");
  if (h && /^bearer /i.test(h)) return { token: h.slice(7).trim(), via: "bearer" };
  const c = req.headers.get("cookie");
  const m = c?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? { token: decodeURIComponent(m[1]), via: "cookie" } : null;
}

/** A suspended business has no usable sessions; `allowSuspended` lets route() answer 403 `suspended` instead of 401. */
export function sessionByHash(tokenHash: string, now = Date.now(), allowSuspended = false): { staff: StaffRow; biz: BizRow } | null {
  const staff = get<StaffRow & { lastSeenAt: number | null }>(
    `SELECT s.* FROM sessions x JOIN staff s ON s.id = x.staffId WHERE x.tokenHash = ? AND x.expiresAt > ? AND s.active = 1`, tokenHash, now);
  if (!staff) return null;
  const biz = get<BizRow>("SELECT * FROM businesses WHERE id = ?", staff.businessId);
  if (!biz || (biz.suspended && !allowSuspended)) return null;
  // last-seen for the platform admin console: at most one write a minute per staff member
  if (!biz.suspended && !((staff.lastSeenAt ?? 0) > now - 60_000)) run("UPDATE staff SET lastSeenAt = ? WHERE id = ?", now, staff.id);
  return { staff, biz };
}

export function authenticate(req: NextRequest): Auth | null {
  const t = tokenFrom(req);
  if (!t || t.token.length > 200) return null;
  const tokenHash = sha256(t.token);
  const s = sessionByHash(tokenHash, Date.now(), true);
  return s ? { ...s, tokenHash, via: t.via } : null;
}

export function cookieHeader(token: string | null): string {
  const secure = process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "0" ? "; Secure" : "";
  return `${COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? SESSION_MS / 1000 : 0}${secure}`;
}

// ---- login with rate limiting ----
const WINDOW = 15 * 60_000;
const USER_LIMIT = 5;
const ip_limit = () => Number(process.env.LOGIN_IP_LIMIT) || 5;

/** Client IP is only knowable behind a proxy we trust (Next route handlers don't expose the socket). */
export function clientIp(req: Request): string | null {
  if (process.env.TRUST_PROXY !== "1") return null;
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const xff = req.headers.get("x-forwarded-for");
  return xff ? xff.split(",").pop()!.trim() : null;
}

const failures = (key: string, now: number) =>
  get<{ n: number; first: number }>("SELECT COUNT(*) n, MIN(at) first FROM login_failures WHERE key = ? AND at > ?", key, now - WINDOW)!;

export type LoginResult = { ok: true; token: string; staff: StaffRow; biz: BizRow } | { ok: false; limited: boolean; retryAfter?: number; suspended?: boolean };

export async function login(code: string, username: string, pin: string, ip: string | null, now = Date.now()): Promise<LoginResult> {
  const userKey = `u:${code.toUpperCase()}|${username.toLowerCase()}`;
  const ipKey = ip ? `ip:${ip}` : null;
  for (const [k, lim] of [[userKey, USER_LIMIT], [ipKey, ip_limit()]] as const) {
    if (!k) continue;
    const f = failures(k, now);
    if (f.n >= lim) return { ok: false, limited: true, retryAfter: Math.max(1, Math.ceil((f.first + WINDOW - now) / 1000)) };
  }
  const biz = get<BizRow>("SELECT * FROM businesses WHERE code = ?", code.toUpperCase());
  const staff = biz ? get<StaffRow & { pinHash: string }>("SELECT * FROM staff WHERE businessId = ? AND username = ? AND active = 1", biz.id, username.toLowerCase()) : undefined;
  // always run one scrypt so unknown business/user costs the same as a wrong PIN
  const ok = await verifyPin(pin, staff?.pinHash ?? (await (dummy ??= hashPin("00000000")))) && !!staff && !!biz;
  if (!ok || !staff || !biz) {
    run("DELETE FROM login_failures WHERE at < ?", now - WINDOW);
    run("INSERT INTO login_failures (key, at) VALUES (?, ?)", userKey, now);
    if (ipKey) run("INSERT INTO login_failures (key, at) VALUES (?, ?)", ipKey, now);
    return { ok: false, limited: false };
  }
  run("DELETE FROM login_failures WHERE key = ?", userKey);
  if (biz.suspended) return { ok: false, limited: false, suspended: true };   // only after correct credentials: never reveals which codes exist
  return { ok: true, token: createSession(staff.id, biz.id, now), staff, biz };
}

export const staffCount = (businessId: string, role: string) =>
  all("SELECT id FROM staff WHERE businessId = ? AND role = ? AND active = 1", businessId, role).length;
