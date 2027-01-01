import type { ChangeEvent, Snapshot } from "../lib/types.ts";
import { all, currentSeq, get, readTx, shared, wake } from "./db.ts";
import { sessionByHash, teamOf, type Auth } from "./auth.ts";
import { loadOrders } from "./orders.ts";
import { eatDayStart } from "./time.ts";
import { toBusiness, toCategory, toProduct, toStaff, toTable } from "./views.ts";
import { ApiError } from "./http.ts";
import { forOldApp, isOldApp } from "./old-app.ts";
import { printsFor } from "./printing.ts";
import { shiftsWaiting } from "./shifts.ts";

const isManager = (a: Auth) => a.staff.role === "owner" || a.staff.role === "manager" || a.staff.role === "accountant";

export function snapshot(a: Auth, now = Date.now()): Snapshot {
  const bid = a.biz.id;
  return readTx(() => ({
    seq: currentSeq(), serverTime: now,
    business: toBusiness(get("SELECT * FROM businesses WHERE id = ?", bid)!),
    staff: (isManager(a) ? all("SELECT * FROM staff WHERE businessId = ? ORDER BY name", bid) : all("SELECT * FROM staff WHERE id = ?", a.staff.id)).map(toStaff),
    categories: all("SELECT * FROM categories WHERE businessId = ? AND active = 1 ORDER BY sort, name", bid).map(toCategory),
    products: all("SELECT * FROM products WHERE businessId = ? AND active = 1 ORDER BY name", bid).map(toProduct),
    tables: all("SELECT * FROM dining_tables WHERE businessId = ? AND archived = 0 ORDER BY zone, name", bid).map(toTable),
    orders: loadOrders("o.businessId = ? AND (o.status IN ('open','billing') OR o.closedAt >= ?) ORDER BY o.number", bid, eatDayStart(now)),
    printer: printsFor(), team: teamOf(a.biz.id), waiting: shiftsWaiting(bid),
  }));
}

const toEvent = (r: Record<string, unknown>): ChangeEvent => ({
  seq: r.seq as number, type: r.type as ChangeEvent["type"], entity: r.entity as ChangeEvent["entity"], id: r.entityId as string,
  ...(r.action ? { action: r.action as ChangeEvent["action"] } : {}),
  data: r.data ? JSON.parse(r.data as string) : null, at: r.at as number,
});

/** Only this business's events; staff records are visible to owner/manager (everyone else only sees their own). */
export function fetchEvents(a: Auth, since: number, limit: number): ChangeEvent[] {
  return all("SELECT * FROM events WHERE businessId = ? AND seq > ? AND (entity != 'staff' OR ? = 1 OR entityId = ?) ORDER BY seq LIMIT ?",
    a.biz.id, since, isManager(a) ? 1 : 0, a.staff.id, limit).map(toEvent);
}

const gone = () => new ApiError(410, "gone", "Cursor is outside the retained event window; fetch /snapshot again");

/** Resolve the cursor: Last-Event-ID (set by EventSource on reconnect) wins over ?since=; default = live only. */
export function cursor(req: Request): number {
  const url = new URL(req.url);
  const raw = req.headers.get("last-event-id") ?? url.searchParams.get("since");
  const seq = readTx(currentSeq);
  if (raw === null || raw === "") return seq;
  if (!/^\d{1,15}$/.test(raw)) throw new ApiError(400, "invalid", "since must be a non-negative integer");
  const since = Number(raw);
  const pruned = Number(get<{ value: string }>("SELECT value FROM meta WHERE key = 'prunedThrough'")?.value ?? 0);
  if (since > seq || since < pruned) throw gone();
  return since;
}

export function eventsJson(a: Auth, since: number) {
  return readTx(() => {
    const events = fetchEvents(a, since, 500);
    return { events, seq: events.length === 500 ? events[499].seq : currentSeq() };
  });
}

const enc = new TextEncoder();
const MAX_STREAMS = 20;
export function eventStream(a: Auth, since: number, req: Request): Response {
  const S = shared(), signal = req.signal, old = isOldApp(req);
  // Other processes (seed/provision CLI, a second worker) cannot call our in-process hub; a cheap poll covers them.
  if (!S.pollTimer) {
    S.pollTimer = setInterval(() => {
      try { const s = currentSeq(); if (s !== S.lastPolled) { S.lastPolled = s; wake(); } } catch { /* db busy: next tick */ }
    }, 2000);
    (S.pollTimer as { unref?: () => void }).unref?.();
  }
  const open = S.streams.get(a.staff.id) ?? 0;
  if (open >= MAX_STREAMS) throw new ApiError(429, "rate_limited", "Too many open event streams for this user");
  S.streams.set(a.staff.id, open + 1);
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      let last = since, closed = false;
      const close = () => {
        if (closed) return;
        closed = true; clearInterval(hb);
        const left = (S.streams.get(a.staff.id) ?? 1) - 1;
        if (left > 0) S.streams.set(a.staff.id, left); else S.streams.delete(a.staff.id);
        S.listeners.delete(flush); signal.removeEventListener("abort", close);
        try { c.close(); } catch { /* already closed */ }
      };
      const send = (s: string) => {
        if (closed) return;
        try { c.enqueue(enc.encode(s)); if ((c.desiredSize ?? 1) < -200) close(); } catch { close(); }   // slow client: drop it, it will resume via Last-Event-ID
      };
      const flush = () => {
        if (closed) return;
        const current = sessionByHash(a.tokenHash);
        if (!current || current.staff.role !== a.staff.role) return close();
        for (;;) {
          const evs = fetchEvents(a, last, 500);
          for (const e of evs) send(`id: ${e.seq}\nevent: change\ndata: ${old ? forOldApp(JSON.stringify(e)) : JSON.stringify(e)}\n\n`);
          if (evs.length) last = evs[evs.length - 1].seq;
          if (evs.length < 500) return;
        }
      };
      const hb = setInterval(() => {
        if (!sessionByHash(a.tokenHash)) return close();      // logged out / deactivated: end the stream
        send(": ping\n\n"); flush();
      }, 15_000);
      cleanup = close;
      S.listeners.add(flush);
      signal.addEventListener("abort", close, { once: true });
      if (signal.aborted) return close();
      send("retry: 3000\n\n");
      flush();
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
