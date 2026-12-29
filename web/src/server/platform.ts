// One registry, no business records. Session hashes are routing hints only. Authentication
// always checks the actual staff session in that customer's file.
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const dataDir = () => path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || "./data");
export interface Customer {
  id: string; code: string; mode: "demo" | "live"; suspended: number; expiresAt: number | null;
  generation: string; createdAt: number;
}
export const GRACE_MS = 24 * 3600_000;
export function lifecycle(c: Customer, now = Date.now()) {
  const graceUntil = c.expiresAt === null ? null : c.expiresAt + GRACE_MS;
  const status = c.suspended ? "suspended" : graceUntil !== null && now >= graceUntil ? "expired"
    : c.expiresAt !== null && now >= c.expiresAt ? "grace" : "active";
  return { mode: c.mode, expiresAt: c.expiresAt, graceUntil, status, paused: !!c.suspended,
    blocked: status === "suspended" || status === "expired" };
}
const globals = globalThis as typeof globalThis & {
  __delvePlatform?: DatabaseSync; __delveContext?: AsyncLocalStorage<Customer>;
};
const context = globals.__delveContext ??= new AsyncLocalStorage<Customer>();
export const currentCustomer = () => context.getStore();
export const inCustomer = <T>(customer: Customer, fn: () => T): T => context.run(customer, fn);
export const customerPath = (c: Pick<Customer, "id" | "generation">, dir = dataDir()) => {
  if (![c.id, c.generation].every(s => /^[0-9a-f-]{36}$/i.test(s))) throw new Error("Invalid database identity");
  return path.join(dir, "customers", c.generation + ".db");
};
export function registry() {
  if (globals.__delvePlatform) return globals.__delvePlatform;
  const dir = dataDir();
  if (existsSync(path.join(dir, "delve.db"))) throw new Error("Legacy database detected. Run the offline split into a new DATA_DIR.");
  const file = path.join(dir, "platform.db");
  if (!existsSync(file) && existsSync(path.join(dir, "customers"))) throw new Error("Missing platform registry");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file, { timeout: 5000 });
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, generation TEXT UNIQUE NOT NULL,
      mode TEXT NOT NULL CHECK(mode IN ('demo','live')), suspended INTEGER NOT NULL DEFAULT 0,
      expiresAt INTEGER, createdAt INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS session_routes (tokenHash TEXT PRIMARY KEY, customerId TEXT NOT NULL, expiresAt INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS routes_expiry ON session_routes(expiresAt);
    CREATE TABLE IF NOT EXISTS identifiers (digest TEXT PRIMARY KEY, customerId TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS admin_sessions (tokenHash TEXT PRIMARY KEY, createdAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS login_failures (key TEXT NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS failures_key ON login_failures(key,at);
    CREATE TABLE IF NOT EXISTS audit (seq INTEGER PRIMARY KEY, customerId TEXT NOT NULL, at INTEGER NOT NULL, action TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS audit_customer ON audit(customerId,seq);
    CREATE TABLE IF NOT EXISTS subscription_payments (
      id TEXT PRIMARY KEY, customerId TEXT NOT NULL REFERENCES customers(id), at INTEGER NOT NULL,
      amount INTEGER NOT NULL CHECK(amount > 0), paidUntil INTEGER NOT NULL, note TEXT NOT NULL DEFAULT '',
      resume INTEGER NOT NULL DEFAULT 0, removedAt INTEGER
    );
    CREATE INDEX IF NOT EXISTS subscription_payments_customer ON subscription_payments(customerId,at);`);
  mkdirSync(path.join(dir, "customers"), { recursive: true, mode: 0o700 });
  return globals.__delvePlatform = db;
}
export const customers = () => registry().prepare("SELECT * FROM customers").all() as unknown as Customer[];
export const byId = (id: string) => registry().prepare("SELECT * FROM customers WHERE id=?").get(id) as unknown as Customer | undefined;
export const byCode = (code: string) => registry().prepare("SELECT * FROM customers WHERE code=?").get(code.toUpperCase()) as unknown as Customer | undefined;
export const bySession = (hash: string) => registry().prepare("SELECT c.* FROM customers c JOIN session_routes s ON c.id=s.customerId WHERE s.tokenHash=? AND s.expiresAt>?").get(hash, Date.now()) as unknown as Customer | undefined;
export function blocked(now = Date.now()) {
  const c = currentCustomer();
  if (!c) return false;
  const live = byId(c.id);
  return !live || live.generation !== c.generation || lifecycle(live, now).blocked;
}
export function register(c: Customer) {
  registry().prepare("INSERT INTO customers(id,code,generation,mode,suspended,expiresAt,createdAt) VALUES(?,?,?,?,?,?,?)")
    .run(c.id, c.code, c.generation, c.mode, c.suspended, c.expiresAt, c.createdAt);
}
// Use the same opaque key for imported lockouts, sign-in and support resets.
export const failureKey = (key: string) => key === "admin" ? key : createHash("sha256").update(key).digest("hex");
export function routeSession(hash: string, id: string, expiresAt: number) {
  registry().prepare("INSERT INTO session_routes VALUES(?,?,?)").run(hash, id, expiresAt);
}
type Action = "created" | "configured" | "suspended" | "reactivated" | "subscription updated" | "payment recorded" | "payment removed" | "handoff issued" |
  "activated" | "access reset" | "migrated" | "restored" | "signed in" | "signed out";
export function audit(customerId: string, action: Action) {
  registry().prepare("INSERT INTO audit(customerId,at,action) VALUES(?,?,?)").run(customerId, Date.now(), action);
}
// Keep the v1 cross-business UUID collision contract without searching other customer files.
// Only type-specific one-way digests are stored. Claims are tombstones, including after a rollback.
export const indexedTables = ["staff","categories","products","dining_tables","orders","order_items","payments","webhooks",
  "entries","money_counts","suppliers","bills","bill_payments","stock_items","stock_moves","stock_counts",
  "employees","absences","payroll_runs","assets","attendance","shifts","leave_requests"];
export function claim(table: string, id: string, customerId: string) {
  const digest = createHash("sha256").update(table + "/" + id).digest("hex");
  const db = registry();
  db.prepare("INSERT OR IGNORE INTO identifiers VALUES(?,?)").run(digest, customerId);
  return db.prepare("SELECT customerId FROM identifiers WHERE digest=?").get(digest)?.customerId === customerId;
}
