"use client";
// Client store: seeded from GET /snapshot, patched by SSE change events (SPEC §6). No state library.
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BACK_OFFICE, type Business, type Category, type ChangeEvent, type Order, type Product, type Snapshot, type Staff, type Table } from "@/lib/types";
import { api, ApiRequestError, errMsg, PAUSED } from "@/lib/client";
import { Dishes } from "./dish";

export type Conn = "connecting" | "live" | "reconnecting";
interface Data {
  /** Raised when a provider reported money, or it was put on a bill. */
  money?: number;
  /** Raised when a guest's problem changed. */
  issues?: number;
  ready: boolean;
  seq: number;
  business: Business | null;
  staff: Staff[];
  categories: Category[];
  products: Product[];
  tables: Table[];
  orders: Order[];
}
const EMPTY: Data = { ready: false, seq: 0, business: null, staff: [], categories: [], products: [], tables: [], orders: [] };

type Action = { t: "snapshot"; s: Snapshot } | { t: "event"; e: ChangeEvent };

function patch<T extends { id: string }>(list: T[], e: ChangeEvent): T[] {
  if (e.type.endsWith(".deleted")) return list.filter((x) => x.id !== e.id);
  const d = e.data as T | null;
  if (!d) return list;
  const i = list.findIndex((x) => x.id === e.id);
  if (i < 0) return [...list, d];
  const next = list.slice();
  next[i] = d;
  return next;
}

function reduce(s: Data, a: Action): Data {
  if (a.t === "snapshot") {
    const x = a.s;
    return { ready: true, seq: x.seq, business: x.business, staff: x.staff, categories: x.categories, products: x.products, tables: x.tables, orders: x.orders };
  }
  const e = a.e;
  if (e.seq <= s.seq) return s; // duplicate / already in snapshot
  const base = { ...s, seq: e.seq };
  switch (e.entity) {
    case "order": return { ...base, orders: patch(s.orders, e) };
    case "product": return { ...base, products: patch(s.products, e) };
    case "category": return { ...base, categories: patch(s.categories, e).sort((a, b) => a.sort - b.sort) };
    case "table": return { ...base, tables: patch(s.tables, e) };
    case "staff": return { ...base, staff: patch(s.staff, e) };
    case "business": return e.data ? { ...base, business: e.data as Business } : base;   // whole, so a setting that was taken away goes here too
    case "money": return { ...base, money: e.seq };
    case "issue": return { ...base, issues: e.seq };
    default: return base;
  }
}

interface Ctx extends Data {
  me: Staff | null;
  conn: Conn;
  /** When the live stream was lost; what is shown is as old as this. */
  lostAt: number | null;
  error: string | null;
  forbidden: boolean;
  paused: boolean;
  logout: () => Promise<void>;
  retry: () => void;
}
const StoreCtx = createContext<Ctx | null>(null);
export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside StoreProvider");
  return c;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [data, dispatch] = useReducer(reduce, EMPTY);
  const [me, setMe] = useState<Staff | null>(null);
  const [conn, setConn] = useState<Conn>("connecting");
  const [lostAt, setLostAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [paused, setPaused] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let es: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dead = false;

    const toLogin = () => router.replace(`/login?next=${encodeURIComponent(location.pathname)}`);

    const open = (since: number) => {
      es?.close();
      const src = new EventSource(`/api/v1/events?since=${since}`);
      es = src;
      src.onopen = () => { setConn("live"); setLostAt(null); };
      src.addEventListener("change", (m) => {
        try { dispatch({ t: "event", e: JSON.parse((m as MessageEvent<string>).data) as ChangeEvent }); } catch { /* ignore malformed */ }
      });
      src.onerror = () => {
        setConn("reconnecting"); setLostAt((x) => x ?? Date.now());
        // CLOSED = fatal (e.g. 410 gone or 401): browser will not retry -> re-snapshot.
        if (src.readyState === EventSource.CLOSED && !dead) {
          src.close();
          timer = setTimeout(load, 2000);
        }
      };
    };

    const load = async () => {
      try {
        const who = await api<{ staff: Staff }>("/me");
        if (dead) return;
        setPaused(false);
        setMe(who.staff);
        if (!BACK_OFFICE.includes(who.staff.role)) { setForbidden(true); return; }
        const snap = await api<Snapshot>("/snapshot");
        if (dead) return;
        dispatch({ t: "snapshot", s: snap });
        setError(null);
        open(snap.seq);
      } catch (e) {
        if (dead) return;
        if (e instanceof ApiRequestError && e.status === 401) return toLogin();
        setError(errMsg(e));
        setConn("reconnecting");
        again();
      }
    };
    const again = () => { clearTimeout(timer); timer = setTimeout(load, 5000); };
    // Any request can be the one that learns the business was switched off. Keep asking, and carry on when it is back.
    const onPaused = () => { es?.close(); setPaused(true); again(); };
    window.addEventListener(PAUSED, onPaused);
    // A stream over a lost network can look open for minutes. The device knows sooner; when it is back, start again from a fresh snapshot.
    const onOffline = () => { setConn("reconnecting"); setLostAt((x) => x ?? Date.now()); };
    window.addEventListener("offline", onOffline); window.addEventListener("online", load);
    load();
    return () => { dead = true; window.removeEventListener(PAUSED, onPaused); window.removeEventListener("offline", onOffline); window.removeEventListener("online", load); es?.close(); clearTimeout(timer); };
  }, [router, attempt]);

  const logout = useCallback(async () => {
    try { await api("/auth/logout", { method: "POST" }); } catch { /* cookie may already be gone */ }
    router.replace("/login");
  }, [router]);
  const retry = useCallback(() => { setError(null); setAttempt((n) => n + 1); }, []);

  const value = useMemo<Ctx>(() => ({ ...data, me, conn, lostAt, error, forbidden, paused, logout, retry }), [data, me, conn, lostAt, error, forbidden, paused, logout, retry]);
  return <StoreCtx.Provider value={value}><Dishes.Provider value={data.products}>{children}</Dishes.Provider></StoreCtx.Provider>;
}

/** Ticks every `ms` so age timers re-render. Initial value 0 avoids calling Date.now() during prerender. */
export function useNow(ms = 15000): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export const orderTableName = (tables: Table[], o: Order) => (o.tableId ? tables.find((t) => t.id === o.tableId)?.name ?? "Table" : null);
export const staffName = (staff: Staff[], id: string) => staff.find((s) => s.id === id)?.name ?? "—";
