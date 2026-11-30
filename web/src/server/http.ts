import { z } from "zod";
import type { NextRequest } from "next/server";
import type { Role } from "../lib/types.ts";
import { authenticate, type Auth } from "./auth.ts";
import { startBackground } from "./webhooks.ts";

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
type Opts = { roles?: Role[]; public?: boolean };
type Params = Promise<Record<string, string>>;

const MAX_BODY = 256 * 1024;
const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/** Every API handler goes through here: auth -> role -> (body validation in the handler) -> error mapping. */
export function route(opts: Opts, fn: (c: Ctx) => Promise<Response> | Response) {
  return async (req: NextRequest, rc: { params: Params }): Promise<Response> => {
    try {
      startBackground();
      const params = (await rc.params) ?? {};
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
        return r.data;
      };
      if (opts.public) return await fn({ req, params, body } as unknown as Ctx);
      const auth = authenticate(req);
      if (!auth) throw new ApiError(401, "unauthorized", "Sign in required");
      if (auth.biz.suspended) throw new ApiError(403, "suspended", "This business is suspended. Contact DELVE support.");
      if (auth.via === "cookie" && !SAFE.has(req.method)) {
        // CSRF belt-and-braces on top of SameSite=Lax: cookie-authenticated writes must be same-origin.
        const origin = req.headers.get("origin");
        if (origin && new URL(origin).host !== req.headers.get("host")) throw forbidden("Cross-origin request rejected");
      }
      if (opts.roles && !opts.roles.includes(auth.staff.role)) throw forbidden();
      return await fn({ ...auth, req, params, body });
    } catch (e) {
      if (e instanceof ApiError) return errorResponse(e);
      const err = e as { errcode?: number; message?: string };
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
export const toApi = (status: number, code: string, message: string, headers?: Record<string, string>) => new ApiError(status, code, message, headers);
/** Validate a path id (UUID). */
export const pathId = (c: { params: Record<string, string> }, key = "id") => {
  const r = id.safeParse(c.params[key]);
  if (!r.success) throw bad(`${key} must be a UUID`);
  return r.data;
};
