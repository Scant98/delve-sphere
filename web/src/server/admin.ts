// Platform admin (SPEC §5): DELVE staff watching every tenant. Separate credential, cookie and session table from tenants.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { PAYMENT_METHODS, type PaymentMethod } from "../lib/types.ts";
import { audit, byId, customers, failureKey, inCustomer, lifecycle, registry } from "./platform.ts";
import { all, get, run, tx, wake } from "./db.ts";
import { hashPin, pinSchema, revokeSessions, safeEqual, sha256 } from "./auth.ts";
import { checkOrigin, ApiError, forbidden, notFound, route, type Ctx } from "./http.ts";
import { DAY, eatDate, eatDayStart } from "./time.ts";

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

/** Read aggregates within exactly one routed file. */
function rows(now: number, id?: string) {
  const today = eatDayStart(now), d30 = today - 29 * DAY;
  return all<R>(
    `SELECT b.*, COALESCE(s.staff, 0) AS staff, COALESCE(s.online, 0) AS online,
            COALESCE(o.openOrders, 0) AS openOrders, COALESCE(o.ordersToday, 0) AS ordersToday,
            COALESCE(o.grossToday, 0) AS grossToday, COALESCE(o.gross30d, 0) AS gross30d,
            (SELECT at FROM events WHERE businessId = b.id ORDER BY seq DESC LIMIT 1) AS lastActivityAt
     FROM businesses b
     LEFT JOIN (SELECT businessId, COUNT(*) AS staff, SUM(lastSeenAt > ?) AS online FROM staff WHERE active = 1 GROUP BY businessId) s ON s.businessId = b.id
     LEFT JOIN (SELECT businessId, SUM(status IN ('open','billing')) AS openOrders,
                       SUM(status = 'paid' AND closedAt >= ?) AS ordersToday,
                       SUM(CASE WHEN status = 'paid' AND closedAt >= ? THEN total ELSE 0 END) AS grossToday,
                       SUM(CASE WHEN status = 'paid' AND closedAt >= ? THEN total ELSE 0 END) AS gross30d
                FROM orders WHERE status IN ('open','billing') OR (status = 'paid' AND closedAt >= ?) GROUP BY businessId) o ON o.businessId = b.id
     ${id ? "WHERE b.id = ?" : ""} ORDER BY b.name COLLATE NOCASE`,
    now - ONLINE_MS, today, today, d30, d30, ...(id ? [id] : []));
}
const row = (r: R, now: number) => ({
  id: r.id as string, code: r.code as string, name: r.name as string, vertical: r.vertical as string, suspended: !!byId(r.id as string)!.suspended, ...lifecycle(byId(r.id as string)!, now),
  createdAt: r.createdAt as number, staff: r.staff as number, online: r.online as number, openOrders: r.openOrders as number,
  ordersToday: r.ordersToday as number, grossToday: r.grossToday as number, gross30d: r.gross30d as number, lastActivityAt: opt<number>(r.lastActivityAt),
});

export function overview(now = Date.now()) {
  const unavailable: string[] = [];
  const businesses = customers().flatMap(c => {
    try { return [inCustomer(c, () => row(rows(now, c.id)[0], now))]; }
    catch {
      unavailable.push(c.code);
      return [];
    }
  }).sort((a,b) => a.name.localeCompare(b.name));
  const sum = (k: "staff" | "online" | "openOrders" | "ordersToday" | "grossToday") => businesses.reduce((n, b) => n + b[k], 0);
  return {
    serverTime: now, unavailable,
    totals: { businesses: businesses.length, suspended: businesses.filter((b) => b.blocked).length, staff: sum("staff"), online: sum("online"),
      openOrders: sum("openOrders"), ordersToday: sum("ordersToday"), grossToday: sum("grossToday") },
    businesses,
  };
}

export function businessDetail(id: string, now = Date.now()) {
  const r = rows(now, id)[0];
  if (!r) throw notFound("Business");
  const today = eatDayStart(now), d14 = today - 13 * DAY, d30 = today - 29 * DAY;
  const days = new Map(all<{ d: number; orders: number; gross: number }>(
    "SELECT CAST((closedAt - ?) / ? AS INTEGER) AS d, COUNT(*) AS orders, SUM(total) AS gross FROM orders WHERE businessId = ? AND status = 'paid' AND closedAt >= ? GROUP BY d",
    d14, DAY, id, d14).map((x) => [x.d, x]));
  // Same rule as reports: change is handed back in cash, so it is netted off cash.
  const byMethod: Record<string, number> = {};
  for (const m of all<{ method: string; amount: number }>(
    `SELECT p.method, SUM(p.amount) AS amount FROM payments p JOIN orders o ON o.id = p.orderId
     WHERE o.businessId = ? AND o.status = 'paid' AND o.closedAt >= ? GROUP BY p.method`, id, d30)) byMethod[m.method] = m.amount;
  const change = get<{ c: number }>("SELECT COALESCE(SUM(paid - total), 0) AS c FROM orders WHERE businessId = ? AND status = 'paid' AND closedAt >= ?", id, d30)!.c;
  if (change) byMethod.cash = (byMethod.cash ?? 0) - change;
  let methods: PaymentMethod[] = [...PAYMENT_METHODS];
  try { if (r.paymentMethods) methods = JSON.parse(r.paymentMethods as string); } catch { /* keep default */ }
  return {
    activationPending: !!get("SELECT 1 FROM activation LIMIT 1"),
    business: { ...row(r, now), tin: opt<string>(r.tin), phone: opt<string>(r.phone), address: opt<string>(r.address), vatRatePercent: r.vatRatePercent as number, paymentMethods: methods },
    staff: all<R>("SELECT id, name, username, role, active, lastSeenAt FROM staff WHERE businessId = ? ORDER BY active DESC, name COLLATE NOCASE", id).map((s) => ({
      id: s.id as string, name: s.name as string, username: s.username as string, role: s.role as string, active: !!s.active,
      lastSeenAt: opt<number>(s.lastSeenAt), online: !!s.active && ((s.lastSeenAt as number | null) ?? 0) > now - ONLINE_MS,
    })),
    byDay: Array.from({ length: 14 }, (_, i) => ({ date: eatDate(d14 + i * DAY), orders: days.get(i)?.orders ?? 0, gross: days.get(i)?.gross ?? 0 })),
    byMethod,
    recentOrders: all<R>(
      `SELECT o.id, o.number, o.status, o.total, o.createdAt, (SELECT name FROM staff WHERE id = o.staffId) AS staffName,
              (SELECT group_concat(DISTINCT method) FROM payments WHERE orderId = o.id) AS methods
       FROM orders o WHERE o.businessId = ? ORDER BY o.createdAt DESC, o.number DESC LIMIT 20`, id).map((o) => ({
      id: o.id as string, number: o.number as number, status: o.status as string, total: o.total as number, staffName: (o.staffName as string) ?? "",
      createdAt: o.createdAt as number, methods: o.methods ? (o.methods as string).split(",") as PaymentMethod[] : [],
    })),
  };
}

// ---------- writes ----------
export const lifecycleBody = z.strictObject({
  suspended: z.boolean().optional(), expiresAt: z.number().int().min(0).max(4102444800000).nullable().optional(),
  mode: z.enum(["demo", "live"]).optional(),
}).refine(b => Object.keys(b).length > 0, "Choose a lifecycle change");
export function updateLifecycle(id: string, b: z.infer<typeof lifecycleBody>) {
  const db = registry();
  db.exec("BEGIN IMMEDIATE");
  try {
    const old = byId(id)!;
    db.prepare("UPDATE customers SET suspended=?,expiresAt=?,mode=? WHERE id=?").run(
      b.suspended === undefined ? old.suspended : Number(b.suspended),
      b.expiresAt === undefined ? old.expiresAt : b.expiresAt, b.mode ?? old.mode, id);
    if (b.suspended !== undefined) audit(id, b.suspended ? "suspended" : "reactivated");
    if (b.expiresAt !== undefined) audit(id, "subscription updated");
    if (b.mode !== undefined) audit(id, "configured");
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; }
  wake();
  return row(rows(Date.now(), id)[0], Date.now());
}

// Return only fixed labels, times and counts. Never forward free text or event payloads.
export function activity(id: string) {
  const actions = registry().prepare("SELECT at,action FROM audit WHERE customerId=? ORDER BY seq DESC LIMIT 100").all(id);
  const operations = all<{ at: number; action: string }>(`SELECT at, CASE
    WHEN entity='order' THEN 'order activity' WHEN entity='business' THEN 'settings changed'
    ELSE 'catalogue changed' END AS action FROM events
    WHERE businessId=? AND entity IN ('order','business','category','product','table') ORDER BY seq DESC LIMIT 100`, id);
  const deliveries = get(`SELECT COUNT(*) AS total, COALESCE(SUM(status='pending'),0) AS pending,
    COALESCE(SUM(status='failed'),0) AS failed FROM webhook_deliveries WHERE businessId=?`, id);
  return { audit: actions, operations, deliveries };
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
