import { z } from "zod";
import type { NextRequest } from "next/server";
import type { Role } from "../lib/types.ts";
import { blocked, bySession, inCustomer } from "./platform.ts";
import { authenticate, sessionByHash, sha256, tokenFrom, type Auth } from "./auth.ts";
import { startBackground } from "./webhooks.ts";
import { isOldApp, oldAppResponse } from "./old-app.ts";

export class ApiError extends Error {
  status: number; code: string; headers?: Record<string, string>;
  constructor(status: number, code: string, message: string, headers?: Record<string, string>) {
    super(message); this.status = status; this.code = code; this.headers = headers;
  }
}
export const bad = (m: string) => new ApiError(400, "invalid", m);
export const unprocessable = (m: string) => new ApiError(422, "invalid", m);
export const forbidden = (m = "You are not allowed to do this") => new ApiError(403, "forbidden", m);
export const notFound = (what = "Resource") => new ApiError(404, "not_found", `${what} not found`);
/** DELVE switched this business off, or its paid time ran out. Clients show their "paused" screen on this code. */
export const paused = () => new ApiError(403, "suspended", "The DELVE service for this business is paused. Contact DELVE to turn it on again.");
export const conflict = (code: string, m: string) => new ApiError(409, code, m);

export function json(data: unknown, status = 200, headers?: Record<string, string>) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });
}
export function errorResponse(e: ApiError) {
  return json({ error: e.code, message: e.message }, e.status, e.headers);
}

export interface Ctx extends Auth {
  req: NextRequest;
  params: Record<string, string>;
  /** Parse + validate the JSON body (empty body = `{}`). */
  body<S extends z.ZodType>(schema: S): Promise<z.infer<S>>;
}
type Opts = { roles?: Role[]; public?: boolean; fresh?: boolean; clock?: boolean };
export function requireFresh(auth: Auth) {
  if (auth.freshUntil <= Date.now()) throw new ApiError(403, "reauth_required", "Sign in again to access this information.");
}
// A slow request body or an asynchronous PIN hash can outlive a session or a role change.
export function recheck(auth: Auth) {
  if (blocked()) throw paused();
  const current = sessionByHash(auth.tokenHash);
  if (!current || current.biz.id !== auth.biz.id || current.staff.id !== auth.staff.id ||
      current.staff.role !== auth.staff.role || current.clockOnly !== auth.clockOnly)
    throw new ApiError(401, "unauthorized", "Sign in again");
}
type Params = Promise<Record<string, string>>;

// Native clients omit Origin. Browsers can also send the opaque origin "null".
export function checkOrigin(req: Request) {
  if (req.headers.get("sec-fetch-site") === "cross-site") throw forbidden("Cross-origin request rejected");
  const origin = req.headers.get("origin");
  if (origin === null) return;
  const url = URL.parse(origin);
  const https = process.env.TRUST_PROXY === "1" && req.headers.get("x-forwarded-proto") === "https";
  if (!url || !["http:", "https:"].includes(url.protocol) || (https && url.protocol !== "https:") || url.host !== req.headers.get("host"))
    throw forbidden("Cross-origin request rejected");
}

const MAX_BODY = 256 * 1024;
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/** Every API handler goes through here: auth -> role -> (body validation in the handler) -> error mapping. */
export function route(opts: Opts, fn: (c: Ctx) => Promise<Response> | Response) {
  return async (req: NextRequest, rc: { params: Params }): Promise<Response> => {
    try {
      startBackground();
      const params = (await rc.params) ?? {};
      const handle = async () => {
        const auth = opts.public ? null : authenticate(req);
        const body = async <S extends z.ZodType>(schema: S): Promise<z.infer<S>> => {
          if (Number(req.headers.get("content-length")) > MAX_BODY) throw new ApiError(413, "invalid", "Body too large");
          const text = await req.text();
          if (text.length > MAX_BODY) throw new ApiError(413, "invalid", "Body too large");
          let raw: unknown = {};
          if (text.trim()) { try { raw = JSON.parse(text); } catch { throw bad("Body must be valid JSON"); } }
          const r = schema.safeParse(raw);
          if (!r.success) {
            const i = r.error.issues[0];
            throw bad(`${i.path.join(".") || "body"}: ${i.message}`);
          }
          if (auth) {
            recheck(auth);
            if (opts.fresh) requireFresh(auth);
          }
          return r.data;
        };
        if (opts.public) return await fn({ req, params, body } as unknown as Ctx);
        if (!auth) throw new ApiError(401, "unauthorized", "Sign in required");
        // The web till says who it works for. The cookie may since belong to someone else: a sign-in in another tab, or the shared time clock.
        const as = req.headers.get("x-delve-staff") ?? req.nextUrl.searchParams.get("as");
        if (as && (as !== auth.staff.id || auth.clockOnly)) throw new ApiError(401, "unauthorized", "Someone else signed in on this browser");
        if (auth.biz.suspended) throw paused();
        if (auth.clockOnly && !opts.clock) throw forbidden("Clock session only");
        if (auth.via === "cookie" && !SAFE.has(req.method)) {
          // CSRF belt-and-braces on top of SameSite=Lax: cookie-authenticated writes must be same-origin.
          checkOrigin(req);
        }
        if (opts.roles && !opts.roles.includes(auth.staff.role)) throw forbidden();
        if (opts.fresh) requireFresh(auth);
        return await fn({ ...auth, req, params, body });
      };
      if (opts.public) return await handle();
      const t = tokenFrom(req);
      const customer = t && t.token.length <= 200 && bySession(sha256(t.token));
      if (!customer) throw new ApiError(401, "unauthorized", "Sign in required");
      const res = await inCustomer(customer, handle);
      return isOldApp(req) ? await oldAppResponse(res) : res;
    } catch (e) {
      if (e instanceof ApiError) return errorResponse(e);
      const err = e as { errcode?: number; message?: string };
      if (err?.message === "foreign_identifier") return json({ error: "id_conflict", message: "Id already in use" }, 409);
      if (err?.errcode === 5 || err?.errcode === 6) return json({ error: "busy", message: "Database busy, retry" }, 503, { "Retry-After": "1" });
      console.error(`[api] ${req.method} ${req.nextUrl.pathname}`, e);
      return json({ error: "internal", message: "Internal error" }, 500);
    }
  };
}

// ---- shared zod bits ----
export const id = z.uuid();
export const text = (max: number) => z.string().trim().min(1).max(max);
export const optText = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : undefined));
export const money = z.number().int().min(0).max(1_000_000_000);
export const MANAGERS: Role[] = ["owner", "manager"];
export const OWNERS: Role[] = ["owner"];
export const SELLERS: Role[] = ["waiter", "cashier", "manager", "owner"];
/** Who takes money, and so counts it and confirms the waiters. */
export const PAYERS: Role[] = ["cashier", "manager", "owner"];
/** Books, HR and reports (SPEC §11): the accountant works here with the owner's powers; managers too, less closing. */
export const BOOKS: Role[] = ["owner", "manager", "accountant"];
export const BOOK_OWNERS: Role[] = ["owner", "accountant"];
export const toApi = (status: number, code: string, message: string, headers?: Record<string, string>) => new ApiError(status, code, message, headers);
/** Validate a path id (UUID). */
export const pathId = (c: { params: Record<string, string> }, key = "id") => {
  const r = id.safeParse(c.params[key]);
  if (!r.success) throw bad(`${key} must be a UUID`);
  return r.data;
};
