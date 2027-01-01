import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { audit, blocked, byCode, failureKey, currentCustomer, inCustomer, registry, routeSession } from "./platform.ts";
import { all, get, run } from "./db.ts";
import type { Mate, Role } from "../lib/types.ts";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, o: { N: number; r: number; p: number }) => Promise<Buffer>;

export interface StaffRow { id: string; businessId: string; name: string; username: string; role: Role; active: number }
export type BizRow = Record<string, unknown> & { id: string; vertical: "restaurant" | "retail"; vatRatePercent: number; name: string };
export interface Auth { staff: StaffRow; biz: BizRow; tokenHash: string; via: "cookie" | "bearer"; freshUntil: number; clockOnly: boolean }

export const FRESH_MS = 15 * 60_000;
const CLOCK_MS = 90_000;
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

export function createSession(staffId: string, businessId: string, now = Date.now(), clockOnly = false): string {
  const token = randomBytes(32).toString("base64url");
  run("INSERT INTO sessions (tokenHash, staffId, businessId, createdAt, expiresAt, clockOnly) VALUES (?,?,?,?,?,?)", sha256(token), staffId, businessId, now, now + (clockOnly ? CLOCK_MS : SESSION_MS), Number(clockOnly));
  if (currentCustomer()) routeSession(sha256(token), businessId, now + (clockOnly ? CLOCK_MS : SESSION_MS));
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
  return m ? { token: m[1], via: "cookie" } : null;
}

/** A suspended business has no usable sessions; `allowSuspended` lets route() answer 403 `suspended` instead of 401. */
export function sessionByHash(tokenHash: string, now = Date.now(), allowSuspended = false): Omit<Auth, "tokenHash" | "via"> | null {
  const staff = get<StaffRow & { lastSeenAt: number | null; signedInAt: number; clockOnly: number }>(
    `SELECT s.id,s.businessId,s.name,s.username,s.role,s.active,s.lastSeenAt,x.createdAt AS signedInAt,x.clockOnly FROM sessions x JOIN staff s ON s.id = x.staffId AND s.businessId=x.businessId WHERE x.tokenHash = ? AND x.expiresAt > ? AND s.active = 1`, tokenHash, now);
  if (!staff) return null;
  const biz = get<BizRow>("SELECT * FROM businesses WHERE id = ?", staff.businessId);
  if (biz && currentCustomer()) biz.suspended = blocked(now) ? 1 : 0;
  if (!biz || (biz.suspended && !allowSuspended)) return null;
  // last-seen for the platform admin console: at most one write a minute per staff member
  if (!biz.suspended && !((staff.lastSeenAt ?? 0) > now - 60_000)) run("UPDATE staff SET lastSeenAt = ? WHERE id = ?", now, staff.id);
  return { staff, biz, freshUntil: staff.signedInAt + FRESH_MS, clockOnly: !!staff.clockOnly };
}

export function authenticate(req: NextRequest): Auth | null {
  const t = tokenFrom(req);
  if (!t || t.token.length > 200) return null;
  const tokenHash = sha256(t.token);
  const s = sessionByHash(tokenHash, Date.now(), true);
  return s ? { ...s, tokenHash, via: t.via } : null;
}

export function cookieHeader(token: string | null, clockOnly = false): string {
  const secure = process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "0" ? "; Secure" : "";
  return `${COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? (clockOnly ? CLOCK_MS : SESSION_MS) / 1000 : 0}${secure}`;
}

// ---- login ----
// Nobody is locked out after wrong PINs (the owner's choice): the right PIN works at once, and there is no limit on tries.
// A program that guesses is only slowed down: after SLOW_AFTER wrong PINs for a username, each wrong answer takes SLOW_MS, and only AT_ONCE are
// checked at a time from one place. By place, so that someone guessing elsewhere cannot keep the staff out.
const WINDOW = 15 * 60_000;
const SLOW_AFTER = 5, SLOW_MS = 2000, AT_ONCE = 2;
const checking = ((globalThis as { __delveChecking?: Map<string, number> }).__delveChecking ??= new Map<string, number>());

/** Client IP is only knowable behind a proxy we trust (Next route handlers don't expose the socket). */
export function clientIp(req: Request): string | null {
  if (process.env.TRUST_PROXY !== "1") return null;
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const xff = req.headers.get("x-forwarded-for");
  return xff ? xff.split(",").pop()!.trim() : null;
}

const failures = (key: string, now: number) =>
  registry().prepare("SELECT COUNT(*) n FROM login_failures WHERE key = ? AND at > ?").get(key, now - WINDOW)!.n as number;

/** The sign-in boxes. Only for someone who is signed in: a business code alone must never tell who works there. */
export const teamOf = (businessId: string) => all<Mate & Record<string, unknown>>("SELECT name, username, role FROM staff WHERE businessId = ? AND active = 1 AND role IN ('waiter', 'cashier', 'kitchen') ORDER BY name", businessId)
  .map(({ name, username, role }): Mate => ({ name, username, role }));

export type LoginResult = { ok: true; token: string; staff: StaffRow; biz: BizRow; team: Mate[] } | { ok: false; limited: boolean; retryAfter?: number; suspended?: boolean };

export async function login(code: string, username: string, pin: string, ip: string | null, now = Date.now(), clockOnly = false): Promise<LoginResult> {
  const customer = byCode(code);
  if (customer && !currentCustomer()) return inCustomer(customer, () => login(code, username, pin, ip, now, clockOnly));
  const userKey = userKeyOf(code, username);
  return await paced(userKey, ip, now, () => checkPin(customer, code, username, pin, userKey, now, clockOnly)) ?? { ok: false, limited: true, retryAfter: 3 };
}

const userKeyOf = (code: string, username: string) => failureKey(`u:${code.toUpperCase()}|${username.toLowerCase()}`);
/** Null: too many PINs are being checked at once from this place. */
async function paced<T>(userKey: string, ip: string | null, now: number, check: () => Promise<T>): Promise<T | null> {
  const place = `${userKey}|${ip ?? ""}`, busy = checking.get(place) ?? 0;
  if (busy >= AT_ONCE && failures(userKey, now) + busy >= SLOW_AFTER) return null;
  checking.set(place, busy + 1);
  try { return await check(); }
  finally { const left = checking.get(place)! - 1; if (left > 0) checking.set(place, left); else checking.delete(place); }
}
async function wrongPin(userKey: string, now: number) {
  registry().prepare("DELETE FROM login_failures WHERE at < ?").run(now - WINDOW);
  registry().prepare("INSERT INTO login_failures (key, at) VALUES (?, ?)").run(userKey, now);
  if (failures(userKey, now) > SLOW_AFTER) await new Promise((r) => setTimeout(r, SLOW_MS));
}

/** The PIN of whoever is signed in, asked once more before what must not happen on a screen left open. Slowed down like a sign-in, never locked. */
export async function confirmPin(a: Auth, pin: string, ip: string | null, now = Date.now()): Promise<"ok" | "wrong" | "busy"> {
  const userKey = userKeyOf(String(a.biz.code), a.staff.username);
  return await paced(userKey, ip, now, async () => {
    const hash = get<{ pinHash: string }>("SELECT pinHash FROM staff WHERE id = ? AND active = 1", a.staff.id)?.pinHash;
    if (hash && await verifyPin(pin, hash) && get("SELECT 1 FROM staff WHERE id = ? AND active = 1 AND pinHash = ?", a.staff.id, hash)) return "ok" as const;
    await wrongPin(userKey, now);
    return "wrong" as const;
  }) ?? "busy";
}

async function checkPin(customer: ReturnType<typeof byCode>, code: string, username: string, pin: string, userKey: string, now: number, clockOnly: boolean): Promise<LoginResult> {
  const biz = customer && get<BizRow>("SELECT * FROM businesses WHERE code = ?", code.toUpperCase());
  const staff = biz ? get<StaffRow & { pinHash: string }>("SELECT * FROM staff WHERE businessId = ? AND username = ? AND active = 1", biz.id, username.toLowerCase()) : undefined;
  // always run one scrypt so unknown business/user costs the same as a wrong PIN
  const ok = await verifyPin(pin, staff?.pinHash ?? (await (dummy ??= hashPin("00000000")))) && !!staff && !!biz;
  // A PIN reset or deactivation may have completed during scrypt.
  if (!ok || !staff || !biz || !get("SELECT 1 FROM staff WHERE id=? AND businessId=? AND active=1 AND pinHash=? AND username=?", staff.id, biz.id, staff.pinHash, staff.username)) {
    await wrongPin(userKey, now);
    return { ok: false, limited: false };
  }
  if (blocked()) return { ok: false, limited: false, suspended: true };   // only after correct credentials: never reveals which codes exist
  audit(biz.id, "signed in");
  return { ok: true, token: createSession(staff.id, biz.id, now, clockOnly), staff, biz, team: teamOf(biz.id) };
}

export const staffCount = (businessId: string, role: string) =>
  all("SELECT id FROM staff WHERE businessId = ? AND role = ? AND active = 1", businessId, role).length;
