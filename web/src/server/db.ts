import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { MIGRATIONS } from "./schema.ts";

// Next bundles every route separately (and dev re-evaluates modules), so ALL shared process state lives on globalThis.
export interface Shared {
  db?: DatabaseSync;
  stmts: Map<string, ReturnType<DatabaseSync["prepare"]>>;
  listeners: Set<() => void>;     // woken after every commit that emitted events (SSE streams, webhook worker)
  dirty: boolean;
  inTx: boolean;
  workerStarted?: boolean;
  streams: Map<string, number>;   // open SSE streams per staff id
  [k: string]: unknown;
}
const g = globalThis as unknown as { __delve?: Shared };
export const shared = (): Shared => (g.__delve ??= { stmts: new Map(), listeners: new Set(), streams: new Map(), dirty: false, inTx: false });

export const RETENTION_MS = 7 * 24 * 3600_000;
export const dataDir = () => path.resolve(process.env.DATA_DIR || "./data");

export function getDb(): DatabaseSync {
  const S = shared();
  if (S.db) return S.db;
  mkdirSync(dataDir(), { recursive: true });
  const db = new DatabaseSync(path.join(dataDir(), "delve.db"), { timeout: 5000 });
  db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;");
  migrate(db);
  S.db = db;
  return db;
}

function migrate(db: DatabaseSync) {
  const cur = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  for (let v = cur; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN IMMEDIATE");
    try {
      // another process may have migrated while we waited for the lock
      const now = (db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
      if (now <= v) { db.exec(MIGRATIONS[v]); db.exec(`PRAGMA user_version = ${v + 1}`); }
      db.exec("COMMIT");
    } catch (e) { db.exec("ROLLBACK"); throw e; }
  }
}

function stmt(sql: string) {
  const S = shared();
  let s = S.stmts.get(sql);
  if (!s) { s = getDb().prepare(sql); S.stmts.set(sql, s); }
  return s;
}
type Row = Record<string, unknown>;
export const all = <T = Row>(sql: string, ...p: SQLInputValue[]) => stmt(sql).all(...p) as T[];
export const get = <T = Row>(sql: string, ...p: SQLInputValue[]) => stmt(sql).get(...p) as T | undefined;
export const run = (sql: string, ...p: SQLInputValue[]) => stmt(sql).run(...p);

/** Write transaction (BEGIN IMMEDIATE: serialises writers, also across processes). Listeners fire only after COMMIT. */
export function tx<T>(fn: () => T): T {
  const S = shared();
  if (S.inTx) throw new Error("nested tx");
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  S.inTx = true; S.dirty = false;
  let out: T;
  try { out = fn(); db.exec("COMMIT"); }
  catch (e) { S.dirty = false; try { db.exec("ROLLBACK"); } catch { /* connection already rolled back */ } throw e; }
  finally { S.inTx = false; }
  if (S.dirty) { S.dirty = false; wake(); }
  return out;
}

/** Read transaction: every query inside sees one consistent WAL snapshot. */
export function readTx<T>(fn: () => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try { return fn(); } finally { db.exec("COMMIT"); }
}

export function wake() {
  for (const l of [...shared().listeners]) { try { l(); } catch (e) { console.error("listener failed", e); } }
}

export const currentSeq = () => get<{ s: number }>("SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name='events'), 0) AS s")!.s;

/** Append a change event (same transaction as the mutation) and queue matching webhook deliveries. */
export function emit(businessId: string, entity: string, id: string, data: unknown | null, action?: string, now = Date.now()): number {
  const type = `${entity}.${data === null ? "deleted" : "upserted"}`;
  const json = data === null ? null : JSON.stringify(data);
  const seq = Number(run(
    "INSERT INTO events (businessId, type, entity, entityId, action, data, at) VALUES (?,?,?,?,?,?,?)",
    businessId, type, entity, id, action ?? null, json, now).lastInsertRowid);
  const hooks = all<{ id: string; events: string }>("SELECT id, events FROM webhooks WHERE businessId = ? AND active = 1", businessId);
  if (hooks.length) {
    const body = JSON.stringify({ id: `evt_${seq}`, seq, type, action: action ?? null, businessId, at: now, data });
    for (const h of hooks) {
      const want = JSON.parse(h.events) as string[];
      if (!want.some((w) => w === "*" || w === type || (action && w === `${type}:${action}`))) continue;
      run("INSERT INTO webhook_deliveries (webhookId, businessId, eventSeq, type, action, body, nextAttemptAt, createdAt) VALUES (?,?,?,?,?,?,?,?)",
        h.id, businessId, seq, type, action ?? null, body, now, now);
    }
  }
  shared().dirty = true;
  return seq;
}

export const bool = (v: unknown) => v === 1 || v === true;
