// Offline tools. The source is opened read-only. Never split in place or restore over a live file.
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, renameSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { migrate } from "../src/server/db.ts";
import { audit, byCode, claim, customerPath, dataDir, failureKey, indexedTables, register, registry, routeSession, type Customer } from "../src/server/platform.ts";

process.umask(0o077);
const tables = (db: DatabaseSync) => db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()
  .map(r => String(r.name)).sort();
function verify(db: DatabaseSync) {
  if (db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok" || db.prepare("PRAGMA foreign_key_check").get())
    throw new Error("Database integrity check failed");
}
async function clone(source: string, file: string) {
  const db = new DatabaseSync(source, { readOnly: true });
  try {
    if (!db.prepare("PRAGMA user_version").get()?.user_version) throw new Error("Expected a DELVE customer database");
    verify(db);
    await backup(db, file);
  } finally { db.close(); }
  const copy = new DatabaseSync(file);
  migrate(copy);
  verify(copy);
  return copy;
}

function index(db: DatabaseSync, c: Customer) {
  for (const table of indexedTables) {
    for (const row of db.prepare(`SELECT id FROM ${table}`).iterate())
      if (!claim(table, String(row.id), c.id)) throw new Error("Identifier collision in " + table);
  }
  for (const row of db.prepare("SELECT tokenHash,expiresAt FROM sessions WHERE expiresAt>?").iterate(Date.now()))
    routeSession(String(row.tokenHash), c.id, Number(row.expiresAt));
}
function checkOwner(db: DatabaseSync, c: Customer) {
  const rows = db.prepare("SELECT id,code FROM businesses").all();
  if (rows.length !== 1 || rows[0].id !== c.id || rows[0].code !== c.code) throw new Error("Wrong customer backup");
  for (const table of tables(db)) {
    if (!/^[a-z_]+$/.test(table)) throw new Error("Invalid schema");
    if (db.prepare(`PRAGMA table_info(${table})`).all().some(col => col.name === "businessId") &&
        db.prepare(`SELECT 1 FROM ${table} WHERE businessId IS NOT ?`).get(c.id)) throw new Error("Mixed customer records");
  }
  verify(db);
}
function copyCustomer(source: string, c: Customer, totals: Map<string, number>) {
  const db = new DatabaseSync(customerPath(c));
  try {
    migrate(db);
    db.prepare("ATTACH DATABASE ? AS legacy").run(source);
    db.exec("PRAGMA foreign_keys=OFF; BEGIN");
    for (const table of tables(db)) {
      if (["login_failures", "admin_sessions"].includes(table)) continue;
      const by = table === "businesses" ? "id=?" : table === "depreciations" ? "assetId IN (SELECT id FROM legacy.assets WHERE businessId=?)"
        : table === "activation" ? "staffId IN (SELECT id FROM legacy.staff WHERE businessId=?)"
        : table === "meta" ? "key='prunedThrough'" : "businessId=?";
      const cols = db.prepare(`PRAGMA table_info(${table})`).all().map(col => '"' + col.name + '"').join(",");
      const result = db.prepare(`INSERT INTO main.${table} (${cols}) SELECT ${cols} FROM legacy.${table} WHERE ${by}`)
        .run(...(table === "meta" ? [] : [c.id]));
      totals.set(table, (totals.get(table) ?? 0) + Number(result.changes));
    }
    // Retain global high watermarks, including deleted events and delivery IDs.
    db.exec("DELETE FROM main.sqlite_sequence; INSERT INTO main.sqlite_sequence SELECT * FROM legacy.sqlite_sequence; COMMIT; DETACH DATABASE legacy; PRAGMA foreign_keys=ON");
    checkOwner(db, c);
    index(db, c);
  } finally { db.close(); }
}
async function split(source: string, dest: string) {
  if (existsSync(dest)) throw new Error("Output must be a new directory");
  const stage = mkdtempSync(dest + ".partial-");
  process.env.DATA_DIR = stage;
  const copy = join(stage, "source.db");
  try {
    const db = await clone(source, copy);
    const platform = registry();
    try {
      const customers = db.prepare("SELECT id,code,suspended,createdAt FROM businesses").all();
      const totals = new Map<string, number>();
      platform.exec("BEGIN IMMEDIATE");
      for (const r of customers) {
        const c: Customer = { id: String(r.id), generation: String(r.id), code: String(r.code), mode: "live",
          createdAt: Number(r.createdAt), suspended: Number(r.suspended), expiresAt: null };
        register(c);
        copyCustomer(copy, c, totals);
        audit(c.id, "migrated");
      }
      for (const table of tables(db)) {
        if (["meta","admin_sessions","login_failures"].includes(table)) continue;
        if (!/^[a-z_]+$/.test(table) || (totals.get(table) ?? 0) !== db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n)
          throw new Error("Unassigned rows or unsupported table: " + table);
      }
      for (const r of db.prepare("SELECT key,at FROM login_failures WHERE at>?").iterate(Date.now() - 900000))
        platform.prepare("INSERT INTO login_failures VALUES(?,?)").run(failureKey(String(r.key)), r.at);
      platform.exec("COMMIT");
      verify(platform);
      console.log("Verified customer files:", customers.length);
    } finally { db.close(); platform.close(); }
    for (const suffix of ["", "-wal", "-shm", "-journal"]) rmSync(copy + suffix, { force: true });
    if (existsSync(dest)) throw new Error("Destination now exists");
    renameSync(stage, dest);
  } catch (e) { rmSync(stage, { recursive: true, force: true }); throw e; }
}

async function restore(code: string, source: string) {
  if (!process.env.DATA_DIR || !existsSync(join(dataDir(), "platform.db"))) throw new Error("Set DATA_DIR to an existing platform");
  const old = byCode(code);
  if (!old) throw new Error("Unknown customer");
  const c = { ...old, generation: randomUUID() };
  const file = customerPath(c);
  const platform = registry();
  try {
    const copy = await clone(source, file);
    try {
      checkOwner(copy, c);
      // Never revive a revoked session or a consumed activation credential.
      copy.exec("DELETE FROM sessions; DELETE FROM activation; DELETE FROM admin_sessions; DELETE FROM login_failures;");
      platform.exec("BEGIN IMMEDIATE");
      index(copy, c);
      platform.prepare("DELETE FROM session_routes WHERE customerId=?").run(c.id);
      if (!platform.prepare("UPDATE customers SET generation=? WHERE id=? AND generation=?").run(c.generation,c.id,old.generation).changes)
        throw new Error("Customer changed during restore");
      audit(c.id, "restored");
    } finally { copy.close(); }
    platform.exec("COMMIT");
  } catch (e) {
    if (platform.isTransaction) platform.exec("ROLLBACK");
    for (const suffix of ["", "-wal", "-shm", "-journal"]) rmSync(file + suffix, { force: true });
    throw e;
  }
  console.log("Restored", c.code, "Previous file retained:", customerPath(old));
}
const [op, first, second, extra] = process.argv.slice(2);
if (!first || !second || extra || !["split","restore"].includes(op)) throw new Error("Usage: databases.ts split SOURCE.db NEW_DIR | restore CODE BACKUP.db");
if (op === "split") await split(resolve(first), resolve(second));
else await restore(first, resolve(second));
