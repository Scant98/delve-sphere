// Browser-side API helper + small formatting utilities (UI only).
export class ApiRequestError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** Fired when the server says this business is switched off. The back office then shows its "paused" screen. */
export const PAUSED = "delve-paused";

export async function api<T = unknown>(path: string, init?: { method?: string; body?: unknown; headers?: Record<string, string> }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: init?.method ?? "GET",
      headers: { ...(init?.body !== undefined ? { "content-type": "application/json" } : {}), ...init?.headers },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiRequestError(0, "network", "Cannot reach the server. Check your connection.");
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try { data = JSON.parse(text); } catch { /* non-JSON body */ }
  }
  if (!res.ok) {
    const e = (data ?? {}) as { error?: string; message?: string };
    if (e.error === "reauth_required" && typeof window !== "undefined")
      window.location.replace("/login?next=" + encodeURIComponent(location.pathname));
    if (e.error === "suspended") window.dispatchEvent(new Event(PAUSED));
    throw new ApiRequestError(res.status, e.error ?? "error", e.message ?? `Request failed (${res.status})`);
  }
  return data as T;
}

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

/** Lists may come back bare or wrapped; accept both. */
export function asList<T>(r: unknown, key: string): T[] {
  if (Array.isArray(r)) return r as T[];
  const v = (r as Record<string, unknown> | null)?.[key];
  return Array.isArray(v) ? (v as T[]) : [];
}

/** UUID v4 that also works on insecure (http LAN) origins. */
export function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---- Time: Africa/Dar_es_Salaam is UTC+3 with no DST ----
const EAT = 3 * 3600_000;
const DAY = 86_400_000;
export const eatDayStart = (ms: number) => Math.floor((ms + EAT) / DAY) * DAY - EAT;
export const eatDate = (ms: number) => new Date(ms + EAT).toISOString().slice(0, 10);
/** "YYYY-MM-DD" (EAT) -> epoch ms of that day's 00:00 EAT */
export const eatDateToMs = (d: string) => Date.parse(`${d}T00:00:00Z`) - EAT;
const dtf = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Dar_es_Salaam", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const tf = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Dar_es_Salaam", hour: "2-digit", minute: "2-digit", hour12: false });
export const fmtDateTime = (ms: number) => dtf.format(ms);
export const fmtTime = (ms: number) => tf.format(ms);
/** "YYYY-MM-DD HH:mm" in EAT, for exports. */
export const eatStamp = (ms: number) => new Date(ms + EAT).toISOString().slice(0, 16).replace("T", " ");
export const fmtAge = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};
export const receiptNo = (n?: number) => (n == null ? "—" : `R-${String(n).padStart(6, "0")}`);

// ---- CSV export (client-side download) ----
type Cell = string | number | null | undefined;
const csvCell = (v: Cell) => {
  if (v == null) return "";
  if (typeof v === "number") return String(v);
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;          // never let a spreadsheet run user text as a formula
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows: Cell[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
export function downloadCsv(filename: string, rows: Cell[][]) {
  const url = URL.createObjectURL(new Blob(["\ufeff", toCsv(rows)], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
