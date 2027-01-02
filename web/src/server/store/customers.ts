// Shop customers. Separate from POS staff and platform admins: own table, own cookie, no shared sessions.
import { siteOnly } from "../../lib/site.ts";
import { randomBytes, randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { normalPhone, type StoreCustomer } from "../../lib/store.ts";
import { clientIp, hashPin, sha256, verifyPin } from "../auth.ts";
import { ApiError, checkOrigin, conflict, forbidden, notFound, route, unprocessable, type Ctx } from "../http.ts";
import { failureKey, registry } from "../platform.ts";
import { all, get, run, tx } from "./db.ts";
import { emailReady, mailReset } from "./email.ts";

export const CUSTOMER_COOKIE = "delve_customer";
const SESSION_MS = 60 * 24 * 3600_000, RESET_MS = 48 * 3600_000, WINDOW = 15 * 60_000;
export const customerCookie = (token: string | null) => {
  const secure = process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE !== "0" ? "; Secure" : "";
  return `${CUSTOMER_COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? SESSION_MS / 1000 : 0}${secure}`;
};
const COLS = "id,name,phone,COALESCE(email,'') AS email,city,address";
export function customerByToken(token: string | undefined): StoreCustomer | null {
  if (!token || token.length > 200) return null;
  return get<StoreCustomer>(`SELECT ${COLS} FROM customers WHERE id=(SELECT customerId FROM customer_sessions WHERE tokenHash=? AND expiresAt>?)`, sha256(token), Date.now()) ?? null;
}
const tokenOf = (req: Request) => req.headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${CUSTOMER_COOKIE}=([^;]+)`))?.[1];

/** Is the shop taking accounts and orders here? Not on the website-only preview, whose disk is temporary. */
export const storeOpen = () => !siteOnly();
type StoreCtx = Pick<Ctx, "params" | "body"> & { req: NextRequest; customer: StoreCustomer };
/** Shop endpoints: same-origin writes, then the customer cookie (unless `open`). */
export const storeRoute = (fn: (c: StoreCtx) => Promise<Response> | Response, open = false) => route({ public: true }, (c) => {
  if (!["GET", "HEAD"].includes(c.req.method)) checkOrigin(c.req);
  const customer = customerByToken(tokenOf(c.req));
  if (!customer && !open) throw new ApiError(401, "unauthorized", "Sign in to continue");
  return fn({ req: c.req, params: c.params, body: c.body, customer: customer as StoreCustomer });
});

// ---------- attempt limits (shared table with staff logins, opaque keys) ----------
const tries = (key: string) => registry().prepare("SELECT COUNT(*) n FROM login_failures WHERE key=? AND at>?").get(failureKey(key), Date.now() - WINDOW)!.n as number;
export function limit(...checks: [string | null, number][]) {
  for (const [key, max] of checks) if (key && tries(key) >= max) throw new ApiError(429, "rate_limited", "Too many attempts. Wait 15 minutes and try again.", { "Retry-After": "900" });
}
export function countTry(...keys: (string | null)[]) {
  registry().prepare("DELETE FROM login_failures WHERE at<?").run(Date.now() - WINDOW);
  for (const k of keys) if (k) registry().prepare("INSERT INTO login_failures(key,at) VALUES(?,?)").run(failureKey(k), Date.now());
}
export const ipKey = (req: Request, what: string) => { const ip = clientIp(req); return ip && `store-${what}-ip:${ip}`; };

// ---------- account ----------
const phone = z.string().trim().max(30).transform((v, ctx) => normalPhone(v) ?? (ctx.addIssue({ code: "custom", message: "enter a phone number like 0746 822 307" }), z.NEVER));
const password = z.string().min(8, "use at least 8 characters").max(200);
export const email = z.union([z.literal(""), z.email("enter a valid email address").max(200)]).transform((v) => v.toLowerCase());
const profile = { name: z.string().trim().min(2, "enter your name").max(120), phone, email, city: z.string().trim().max(80), address: z.string().trim().max(300) };
export const registerBody = z.object({ ...profile, email: email.default(""), city: profile.city.default(""), address: profile.address.default(""), password });
export const profileBody = z.object(profile);
export const loginBody = z.object({ login: z.string().trim().min(1).max(200), password: z.string().min(1).max(200) });
export const passwordBody = z.object({ current: z.string().min(1).max(200), password });
export const resetBody = z.object({ token: z.string().min(20).max(200), password });

function startSession(customerId: string) {
  const token = randomBytes(32).toString("base64url");
  run("DELETE FROM customer_sessions WHERE expiresAt<?", Date.now());
  run("INSERT INTO customer_sessions VALUES(?,?,?)", sha256(token), customerId, Date.now() + SESSION_MS);
  return token;
}
function assertFree(b: { phone: string; email: string }, self = "") {
  if (get("SELECT 1 FROM customers WHERE phone=? AND id<>?", b.phone, self)) throw conflict("phone_taken", "This phone number already has an account. Sign in instead.");
  if (b.email && get("SELECT 1 FROM customers WHERE email=? AND id<>?", b.email, self)) throw conflict("email_taken", "This email already has an account. Sign in instead.");
}
export async function register(req: Request, b: z.infer<typeof registerBody>) {
  const key = ipKey(req, "register");
  limit([key, 10]); countTry(key);
  const hash = await hashPin(b.password);
  return tx(() => {
    assertFree(b);
    const id = randomUUID();
    run("INSERT INTO customers(id,name,phone,email,passwordHash,city,address,createdAt) VALUES(?,?,?,?,?,?,?,?)", id, b.name, b.phone, b.email || null, hash, b.city, b.address, Date.now());
    return startSession(id);
  });
}
let dummy: Promise<string> | undefined;
export async function login(req: Request, b: z.infer<typeof loginBody>) {
  const who = b.login.includes("@") ? b.login.toLowerCase() : normalPhone(b.login) ?? b.login;
  const user = `store-login:${who}`, ip = ipKey(req, "login");
  limit([user, 6], [ip, 30]);
  countTry(user, ip);   // counted before the slow hash, so parallel guesses cannot slip past the limit
  const c = get<{ id: string; passwordHash: string }>("SELECT id,passwordHash FROM customers WHERE phone=? OR email=?", who, who);
  const ok = await verifyPin(b.password, c?.passwordHash ?? await (dummy ??= hashPin("no such customer")));
  if (!c || !ok || get<{ passwordHash: string }>("SELECT passwordHash FROM customers WHERE id=?", c.id)?.passwordHash !== c.passwordHash) throw forbidden("Wrong phone, email or password");
  registry().prepare("DELETE FROM login_failures WHERE key=?").run(failureKey(user));
  return startSession(c.id);
}
export function logout(req: Request) { const t = tokenOf(req); if (t) run("DELETE FROM customer_sessions WHERE tokenHash=?", sha256(t)); }
export function saveProfile(id: string, b: z.infer<typeof profileBody>) {
  return tx(() => {
    assertFree(b, id);
    run("UPDATE customers SET name=?,phone=?,email=?,city=?,address=? WHERE id=?", b.name, b.phone, b.email || null, b.city, b.address, id);
    return get<StoreCustomer>(`SELECT ${COLS} FROM customers WHERE id=?`, id)!;
  });
}
function setPassword(id: string, hash: string) {
  run("UPDATE customers SET passwordHash=?,resetHash=NULL,resetExpiresAt=NULL WHERE id=?", hash, id);
  run("DELETE FROM customer_sessions WHERE customerId=?", id);   // signs out every other device
  return startSession(id);
}
export async function changePassword(id: string, b: z.infer<typeof passwordBody>) {
  const key = `store-password:${id}`;
  limit([key, 6]); countTry(key);
  if (!await verifyPin(b.current, get<{ passwordHash: string }>("SELECT passwordHash FROM customers WHERE id=?", id)!.passwordHash)) throw forbidden("The current password is wrong");
  const hash = await hashPin(b.password);
  return tx(() => setPassword(id, hash));
}
export async function resetPassword(b: z.infer<typeof resetBody>) {
  const hash = await hashPin(b.password);
  return tx(() => {
    const c = get<{ id: string }>("SELECT id FROM customers WHERE resetHash=? AND resetExpiresAt>?", sha256(b.token), Date.now());
    if (!c) throw forbidden("This link has expired or was already used. Ask us for a new one.");
    return setPassword(c.id, hash);
  });
}

export const forgotBody = z.object({ login: z.string().trim().min(1).max(200) });
/** The customer asked for a password link. Says nothing about whether the account exists. */
export function requestReset(req: Request, b: z.infer<typeof forgotBody>) {
  if (!emailReady()) throw unprocessable("We cannot send email yet. Message us and we send you a link.");
  const who = b.login.includes("@") ? b.login.toLowerCase() : normalPhone(b.login) ?? b.login;
  const user = `store-forgot:${who}`, ip = ipKey(req, "forgot");
  limit([user, 3], [ip, 10]); countTry(user, ip);
  const c = get<StoreCustomer>(`SELECT ${COLS} FROM customers WHERE phone=? OR email=?`, who, who);
  if (c?.email) tx(() => mailReset(c, resetLink(c.id, 3600_000), Date.now() + 3600_000));
}

// ---------- admin ----------
export const adminCustomers = () => all(`SELECT ${COLS},createdAt,(SELECT COUNT(*) FROM orders o WHERE o.customerId=c.id) AS orders FROM customers c ORDER BY createdAt DESC`);
/** One-time link to set a new password: emailed to the customer, or passed on by staff (many customers have no email). */
export function resetLink(id: string, lifetime = RESET_MS) {
  const token = randomBytes(32).toString("base64url");
  if (!run("UPDATE customers SET resetHash=?,resetExpiresAt=? WHERE id=?", sha256(token), Date.now() + lifetime, id).changes) throw notFound("Customer");
  return `/hardware/reset?token=${token}`;
}
