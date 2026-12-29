// Platform admin (SPEC §5): DELVE staff watching every tenant. Separate credential, cookie and session table from tenants.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { PAYMENT_METHODS, type PaymentMethod } from "../lib/types.ts";
import { audit, byId, customers, failureKey, inCustomer, lifecycle, registry } from "./platform.ts";
import { all, get, run, tx, wake } from "./db.ts";
import { hashPin, pinSchema, revokeSessions, safeEqual, sha256 } from "./auth.ts";
import { checkOrigin, ApiError, conflict, forbidden, notFound, route, type Ctx } from "./http.ts";

export const ADMIN_COOKIE = "delve_admin";
const SESSION_MS = 12 * 3600_000;
const WINDOW = 15 * 60_000, MAX_FAILURES = 20;
const ONLINE_MS = 2 * 60_000;
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

export const adminCookie = (token: string | null) => {
  const secure = process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "0" ? "; Secure" : "";
  return `${ADMIN_COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${token ? SESSION_MS / 1000 : 0}${secure}`;
};
const cookieToken = (req: Request) => req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${ADMIN_COOKIE}=([^;]+)`))?.[1];

type AdminCtx = Pick<Ctx, "req" | "params" | "body">;
/** Every /admin handler: enabled? -> same-origin writes -> admin cookie (unless `open`). Never accepts tenant sessions or bearer tokens. */
export const adminRoute = (fn: (c: AdminCtx) => Promise<Response> | Response, open = false) => route({ public: true }, (c) => {
  if (!process.env.ADMIN_KEY) throw forbidden("The admin console is disabled (ADMIN_KEY is not set)");
  if (!SAFE.has(c.req.method)) {
    checkOrigin(c.req);
  }
  if (!open) {
    const t = cookieToken(c.req);
    if (!t || t.length > 200 || !get("SELECT 1 FROM admin_sessions WHERE tokenHash = ? AND expiresAt > ?", sha256(t), Date.now()))
      throw new ApiError(401, "unauthorized", "Admin sign in required");
  }
  if (c.params.id) {
    if (!z.uuid().safeParse(c.params.id).success) throw new ApiError(400, "invalid", "Invalid customer id");
    const customer = byId(c.params.id);
    if (!customer) throw notFound("Business");
    return inCustomer(customer, () => fn(c));
  }
  return fn(c);
});

export const adminLoginBody = z.object({ key: z.string().min(1).max(200) });
/** Returns a fresh session token. */
export function adminLogin(key: string, now = Date.now()): string {
  const f = get<{ n: number; first: number }>("SELECT COUNT(*) n, MIN(at) first FROM login_failures WHERE key = 'admin' AND at > ?", now - WINDOW)!;
  if (f.n >= MAX_FAILURES)
    throw new ApiError(429, "rate_limited", "Too many failed attempts. Try again later.", { "Retry-After": String(Math.max(1, Math.ceil((f.first + WINDOW - now) / 1000))) });
  if (!safeEqual(key, process.env.ADMIN_KEY!)) {
    run("INSERT INTO login_failures (key, at) VALUES ('admin', ?)", now);
    throw forbidden("Invalid admin key");
  }
  const token = randomBytes(32).toString("base64url");
  run("DELETE FROM admin_sessions WHERE expiresAt < ?", now);
  run("INSERT INTO admin_sessions (tokenHash, createdAt, expiresAt) VALUES (?,?,?)", sha256(token), now, now + SESSION_MS);
  return token;
}
export function adminLogout(req: Request) {
  const t = cookieToken(req);
  if (t) run("DELETE FROM admin_sessions WHERE tokenHash = ?", sha256(t));
}

// ---------- reads ----------
type R = Record<string, unknown>;
const opt = <T>(v: unknown) => (v === null || v === undefined ? undefined : (v as T));

/** What DELVE needs to run an account. Sales, orders and takings belong to the business and are never read here. */
const account = (id: string) => get<R>(
  `SELECT b.id, b.code, b.name, b.vertical, b.createdAt, b.tin, b.phone, b.address, b.vatRatePercent, b.paymentMethods,
          COUNT(s.id) AS staff, COALESCE(SUM(s.lastSeenAt > ?), 0) AS online, (SELECT MAX(lastSeenAt) FROM staff) AS lastActivityAt
   FROM businesses b LEFT JOIN staff s ON s.businessId = b.id AND s.active = 1 WHERE b.id = ? GROUP BY b.id`, Date.now() - ONLINE_MS, id);
const row = (r: R, now: number) => {
  const c = byId(r.id as string)!;
  return {
    id: c.id, code: c.code, name: r.name as string, vertical: r.vertical as string, suspended: !!c.suspended, ...lifecycle(c, now),
    createdAt: r.createdAt as number, staff: r.staff as number, online: r.online as number, lastActivityAt: opt<number>(r.lastActivityAt),
  };
};

export function overview(now = Date.now()) {
  const unavailable: string[] = [];
  const businesses = customers().flatMap(c => {
    try { return [inCustomer(c, () => row(account(c.id)!, now))]; }
    catch {
      unavailable.push(c.code);
      return [];
    }
  }).sort((a,b) => a.name.localeCompare(b.name));
  const sum = (k: "staff" | "online") => businesses.reduce((n, b) => n + b[k], 0);
  return {
    serverTime: now, unavailable,
    totals: { businesses: businesses.length, suspended: businesses.filter((b) => b.blocked).length, staff: sum("staff"), online: sum("online") },
    businesses,
  };
}

export function businessDetail(id: string, now = Date.now()) {
  const r = account(id);
  if (!r) throw notFound("Business");
  let methods: PaymentMethod[] = [...PAYMENT_METHODS];
  try { if (r.paymentMethods) methods = JSON.parse(r.paymentMethods as string); } catch { /* keep default */ }
  return {
    serverTime: now, activationPending: !!get("SELECT 1 FROM activation LIMIT 1"),
    business: { ...row(r, now), tin: opt<string>(r.tin), phone: opt<string>(r.phone), address: opt<string>(r.address), vatRatePercent: r.vatRatePercent as number, paymentMethods: methods },
    staff: all<R>("SELECT id, name, username, role, active, lastSeenAt FROM staff WHERE businessId = ? ORDER BY active DESC, name COLLATE NOCASE", id).map((s) => ({
      id: s.id as string, name: s.name as string, username: s.username as string, role: s.role as string, active: !!s.active,
      lastSeenAt: opt<number>(s.lastSeenAt), online: !!s.active && ((s.lastSeenAt as number | null) ?? 0) > now - ONLINE_MS,
    })),
    payments: registry().prepare("SELECT id, at, amount, paidUntil, note FROM subscription_payments WHERE customerId = ? AND removedAt IS NULL ORDER BY at DESC, rowid DESC LIMIT 100").all(id),
  };
}

// ---------- writes ----------
export const lifecycleBody = z.strictObject({
  suspended: z.boolean().optional(), expiresAt: z.number().int().min(0).max(4102444800000).nullable().optional(),
  mode: z.enum(["demo", "live"]).optional(),
}).refine(b => Object.keys(b).length > 0, "Choose a lifecycle change");
/** Run `fn` as one registry transaction, wake the background workers, and answer with the fresh overview row. */
function change(id: string, fn: (db: ReturnType<typeof registry>) => void) {
  const db = registry();
  db.exec("BEGIN IMMEDIATE");
  try { fn(db); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
  wake();
  return row(account(id)!, Date.now());
}
export const updateLifecycle = (id: string, b: z.infer<typeof lifecycleBody>) => change(id, (db) => {
  const old = byId(id)!;
  db.prepare("UPDATE customers SET suspended=?,expiresAt=?,mode=? WHERE id=?").run(
    b.suspended === undefined ? old.suspended : Number(b.suspended),
    b.expiresAt === undefined ? old.expiresAt : b.expiresAt, b.mode ?? old.mode, id);
  if (b.suspended !== undefined) audit(id, b.suspended ? "suspended" : "reactivated");
  if (b.expiresAt !== undefined) audit(id, "subscription updated");
  if (b.mode !== undefined) audit(id, "configured");
});

/** What a business paid DELVE for the software. `id` comes from the client, so a retried request is recorded once. */
export const paymentBody = z.strictObject({
  id: z.uuid(), amount: z.number().int().positive().max(1_000_000_000), paidUntil: z.number().int().positive().max(4102444800000),
  note: z.string().trim().max(200).default(""), resume: z.boolean().default(false),
});
export const recordPayment = (id: string, b: z.infer<typeof paymentBody>) => change(id, (db) => {
  const seen = db.prepare("SELECT customerId, amount, paidUntil, note, resume, removedAt FROM subscription_payments WHERE id=?").get(b.id);
  if (seen) {
    if (seen.customerId !== id || seen.amount !== b.amount || seen.paidUntil !== b.paidUntil || seen.note !== b.note || !!seen.resume !== b.resume || seen.removedAt !== null) throw conflict("id_conflict", "Payment id already in use");
    return;
  }
  db.prepare("INSERT INTO subscription_payments(id,customerId,at,amount,paidUntil,note,resume) VALUES(?,?,?,?,?,?,?)").run(b.id, id, Date.now(), b.amount, b.paidUntil, b.note, Number(b.resume));
  db.prepare("UPDATE customers SET expiresAt=? WHERE id=?").run(b.paidUntil, id);
  audit(id, "payment recorded");
  if (b.resume && byId(id)!.suspended) {
    db.prepare("UPDATE customers SET suspended=0 WHERE id=?").run(id);
    audit(id, "reactivated");
  }
});
/** Takes a mistyped payment off the list. The row stays, so a late retry of it cannot bring it back. The paid-until date is changed separately. */
export const removePayment = (id: string, payment: string) => change(id, (db) => {
  if (!db.prepare("UPDATE subscription_payments SET removedAt=? WHERE id=? AND customerId=? AND removedAt IS NULL").run(Date.now(), payment, id).changes) throw notFound("Payment");
  audit(id, "payment removed");
});

// Return only fixed labels, times and counts. Never forward free text or event payloads, nor anything that shows how much a business sells.
export function activity(id: string) {
  const actions = registry().prepare("SELECT at,action FROM audit WHERE customerId=? ORDER BY seq DESC LIMIT 100").all(id);
  const operations = all<{ at: number; action: string }>(`SELECT at, CASE
    WHEN entity='business' THEN 'settings changed'
    ELSE 'catalogue changed' END AS action FROM events
    WHERE businessId=? AND entity IN ('business','category','product','table') ORDER BY seq DESC LIMIT 100`, id);
  // Yes or no only: a count would follow the number of orders.
  const has = (status: string) => !!get("SELECT 1 FROM webhook_deliveries WHERE businessId=? AND status=? LIMIT 1", id, status);
  return { audit: actions, operations, deliveries: { pending: has("pending"), failed: has("failed") } };
}

export const pinBody = z.object({ pin: pinSchema });
/** Support reset for a locked-out user: new PIN, every session revoked, login lockout cleared. */
export async function resetPin(businessId: string, staffId: string, pin: string) {
  const s = get<{ username: string; code: string }>(
    "SELECT s.username, b.code FROM staff s JOIN businesses b ON b.id = s.businessId WHERE s.id = ? AND s.businessId = ?", staffId, businessId);
  if (!s) throw notFound("Staff member");
  const hash = await hashPin(pin);
  tx(() => {
    run("UPDATE staff SET pinHash=? WHERE id=? AND businessId=?", hash, staffId, businessId);
    run("DELETE FROM activation WHERE staffId=?", staffId);
    revokeSessions(staffId);
  });
  registry().prepare("DELETE FROM login_failures WHERE key=?").run(failureKey(`u:${s.code}|${s.username}`));
  audit(businessId, "access reset");
}
