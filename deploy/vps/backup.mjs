import { DatabaseSync, backup } from "node:sqlite";
import { join } from "node:path";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";

process.umask(0o077);
const { DATA_DIR, BACKUP_DIR } = process.env;
if (!DATA_DIR || !BACKUP_DIR) throw new Error("Set DATA_DIR and BACKUP_DIR");
const code = process.argv[2]?.toUpperCase();
if (process.argv.length > 3 || (code !== undefined && !/^[A-Z0-9]{1,20}$/.test(code))) throw new Error("Usage: backup.mjs [CODE]");
const prefix = code ? "customer-" + code + "-" : "platform-";
const dest = join(BACKUP_DIR, prefix + Date.now());
const stage = dest + ".partial";
mkdirSync(stage, { mode: 0o700 });

async function snapshot(source, file, owner) {
  const db = new DatabaseSync(source, { readOnly: true, timeout: 5000 });
  try { await backup(db, file); } finally { db.close(); }
  const copy = new DatabaseSync(file, { readOnly: true });
  try {
    if (copy.prepare("PRAGMA integrity_check").get().integrity_check !== "ok" ||
        copy.prepare("PRAGMA foreign_key_check").get()) throw new Error("Backup verification failed");
    if (owner) {
      const rows = copy.prepare("SELECT id,code FROM businesses").all();
      if (rows.length !== 1 || rows[0].id !== owner.id || rows[0].code !== owner.code) throw new Error("Wrong customer file");
    }
  } finally { copy.close(); }
}

try {
  const platform = join(DATA_DIR, "platform.db");
  if (!code) await snapshot(platform, join(stage,"platform.db"));
  // The hardware store (catalogue, pictures, customers, orders). Created on the first visit to /hardware.
  const store = join(DATA_DIR, "store.db");
  if (!code && existsSync(store)) await snapshot(store, join(stage,"store.db"));
  const db = new DatabaseSync(code ? platform : join(stage,"platform.db"), { readOnly: true });
  const list = code ? db.prepare("SELECT * FROM customers WHERE code=?").all(code) : db.prepare("SELECT * FROM customers").all();
  db.close();
  if (code && list.length !== 1) throw new Error("Customer not found");
  mkdirSync(join(stage,"customers"));
  for (const c of list) {
    if (!/^[0-9a-f-]{36}$/i.test(c.generation)) throw new Error("Invalid generation");
    const file = c.generation + ".db";
    await snapshot(join(DATA_DIR, "customers", file), join(stage,"customers",file), c);
  }
  renameSync(stage, dest);
  console.log(dest);
} catch (e) { rmSync(stage, { recursive: true, force: true }); throw e; }
// Scope retention by backup kind. Only rotate completed backup sets.
const copies = readdirSync(BACKUP_DIR).filter(f => f.startsWith(prefix) && /^\d{13}$/.test(f.slice(prefix.length))).sort();
for (const old of copies.slice(0, -7)) rmSync(join(BACKUP_DIR, old), { recursive: true });
