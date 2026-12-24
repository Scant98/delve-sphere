// The hardware store keeps its own file, store.db, next to platform.db: catalogue, pictures, customers and orders.
// Pictures live in the database so one file is the whole shop, in backups too.
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite";
import catalog from "../../lib/delve-hardware.json" with { type: "json" };
import sizes from "../../lib/hardware-image-sizes.json" with { type: "json" };
import { CATEGORIES } from "../../lib/store.ts";
import { dataDir } from "../platform.ts";
import costs from "./supplier-costs.json" with { type: "json" };

const MIGRATIONS: { sql: string; seed?: (db: DatabaseSync) => void }[] = [{
  sql: `
  CREATE TABLE products (
    id TEXT PRIMARY KEY, model TEXT NOT NULL, brand TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL,
    price INTEGER CHECK(price > 0), stock INTEGER CHECK(stock >= 0), cost INTEGER, supplierNote TEXT, ports INTEGER, power TEXT,
    featured INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, position INTEGER NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
  );
  CREATE INDEX products_category ON products(category, position);
  CREATE TABLE banners (
    id TEXT PRIMARY KEY, section TEXT NOT NULL CHECK(section IN ('new','wide','support')), tag TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
    href TEXT NOT NULL, cta TEXT NOT NULL, productId TEXT REFERENCES products(id) ON DELETE SET NULL, position INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1
  );
  -- src: a file shipped with the site. data: a picture uploaded in the admin (always re-encoded WebP).
  CREATE TABLE pictures (
    id TEXT PRIMARY KEY, productId TEXT REFERENCES products(id) ON DELETE CASCADE, bannerId TEXT UNIQUE REFERENCES banners(id) ON DELETE CASCADE,
    src TEXT, data BLOB, width INTEGER NOT NULL, height INTEGER NOT NULL, position INTEGER NOT NULL, createdAt INTEGER NOT NULL,
    CHECK((src IS NULL) <> (data IS NULL)), CHECK((productId IS NULL) <> (bannerId IS NULL))
  );
  CREATE INDEX pictures_product ON pictures(productId, position);
  CREATE TABLE customers (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT UNIQUE NOT NULL, email TEXT UNIQUE, passwordHash TEXT NOT NULL,
    city TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', resetHash TEXT, resetExpiresAt INTEGER, createdAt INTEGER NOT NULL
  );
  CREATE TABLE customer_sessions (tokenHash TEXT PRIMARY KEY, customerId TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, expiresAt INTEGER NOT NULL);
  CREATE TABLE orders (
    invoice TEXT PRIMARY KEY, customerId TEXT NOT NULL REFERENCES customers(id), status TEXT NOT NULL, fulfilment TEXT NOT NULL CHECK(fulfilment IN ('delivery','pickup')),
    deliveryFee INTEGER, vatPercent REAL NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, city TEXT NOT NULL, address TEXT NOT NULL, note TEXT NOT NULL,
    courier TEXT NOT NULL DEFAULT '', courierRef TEXT NOT NULL DEFAULT '', eta TEXT NOT NULL DEFAULT '', createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL
  );
  CREATE INDEX orders_customer ON orders(customerId, createdAt);
  -- model, brand and price are copied: an invoice never changes when the catalogue does.
  CREATE TABLE order_items (
    invoice TEXT NOT NULL REFERENCES orders(invoice), line INTEGER NOT NULL, productId TEXT NOT NULL, model TEXT NOT NULL, brand TEXT NOT NULL,
    qty INTEGER NOT NULL CHECK(qty > 0), unitPrice INTEGER CHECK(unitPrice > 0), reserved INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(invoice, line)
  );
  CREATE TABLE order_events (seq INTEGER PRIMARY KEY, invoice TEXT NOT NULL REFERENCES orders(invoice), at INTEGER NOT NULL, status TEXT, note TEXT NOT NULL DEFAULT '');
  CREATE INDEX events_invoice ON order_events(invoice, seq);
  CREATE TABLE payments (
    id TEXT PRIMARY KEY, invoice TEXT NOT NULL REFERENCES orders(invoice), method TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0),
    reference TEXT NOT NULL, status TEXT NOT NULL, trackingId TEXT UNIQUE, redirectUrl TEXT, at INTEGER NOT NULL
  );
  CREATE INDEX payments_invoice ON payments(invoice);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  seed: seedCatalog,
}, {
  sql: `
  ALTER TABLE orders ADD COLUMN email TEXT NOT NULL DEFAULT '';
  -- Outgoing email. text and html are emptied once a message is sent or given up.
  CREATE TABLE emails (
    seq INTEGER PRIMARY KEY, id TEXT UNIQUE NOT NULL, recipient TEXT NOT NULL, subject TEXT NOT NULL, text TEXT NOT NULL, html TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('waiting','sent','failed')), tries INTEGER NOT NULL, nextAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL, error TEXT NOT NULL DEFAULT '', createdAt INTEGER NOT NULL
  );
  CREATE INDEX emails_status ON emails(status, nextAt);`,
}];

const FEATURED = ["huawei-ap371-213", "hikvision-ds-2cd3141g2-liuf-2-8mm-o-std-381", "sg3428mp", "zkteco-ml300-484", "yealink-w71p-93",
  "tp-link-deco-x10-3-pack-260", "hikvision-ds-7732nxi-k4-16p-403", "zkteco-senseface-t1-511", "mercusys-mb115-4g-296", "zkteco-zkp8012-111"];

function seedCatalog(db: DatabaseSync) {
  const now = Date.now(), slug = new Map(CATEGORIES.map((c) => [c.name as string, c.slug]));
  const product = db.prepare("INSERT INTO products(id,model,brand,category,description,cost,supplierNote,ports,power,featured,position,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)");
  const picture = db.prepare("INSERT INTO pictures(id,productId,bannerId,src,width,height,position,createdAt) VALUES(?,?,?,?,?,?,0,?)");
  for (const [i, p] of (catalog as { id: string; model: string; brand: string; category: string; description: string; image?: string; ports?: number; power?: string }[]).entries()) {
    const c = (costs as Record<string, { cost?: number; note?: string }>)[p.id];
    product.run(p.id, p.model, p.brand, slug.get(p.category)!, p.description, c?.cost ?? null, c?.note ?? null, p.ports ?? null, p.power ?? null, Number(FEATURED.includes(p.id)), i, now, now);
    if (p.image) { const [w, h] = (sizes as unknown as Record<string, [number, number]>)[p.image] ?? [240, 180]; picture.run(randomUUID(), p.id, null, p.image, w, h, now); }
  }
  const has = db.prepare("SELECT category,model FROM products WHERE id=?");
  const banner = db.prepare("INSERT INTO banners(id,section,tag,title,body,href,cta,productId,position) VALUES(?,?,?,?,?,?,?,?,?)");
  const add = (section: string, i: number, tag: string, title: string, body: string, productId: string | null, cta = "", href = `/hardware/p/${productId}`) => {
    if (productId && !has.get(productId)) return;
    banner.run(randomUUID(), section, tag, title, body, href, cta, productId, i);
  };
  add("new", 0, "Wi-Fi", "Huawei AP371", "Ceiling access point for offices, shops and hotels.", "huawei-ap371-213");
  add("new", 1, "Door access", "Hikvision face terminal", "Open the door and record attendance with a face, a card or a code.", "hikvision-ds-k1t344mbfwx-e1-416");
  add("new", 2, "Cameras", "Hikvision ColorVu bullet", "See the yard in colour, day and night.", "hikvision-ds-2cd3047g3e-liuf-s-4mm-387");
  add("new", 3, "Smart locks", "ZKTeco ML300", "Fingerprint and keypad lock for home and office doors.", "zkteco-ml300-484");
  add("new", 4, "Alarms", "Hikvision AX Pro kit", "A wireless alarm for the whole building in one box.", "hikvision-ds-pwa64-kit-we-429");
  add("new", 5, "Phones", "Yealink W71P", "Cordless office phone with its own base station.", "yealink-w71p-93");
  add("new", 6, "4G internet", "Mercusys MB115-4G", "Put in a SIM card and share the internet over Wi-Fi.", "mercusys-mb115-4g-296");
  add("wide", 0, "Wi-Fi", "Whole-home mesh Wi-Fi", "Three units, one network, from the gate to the back room.", "tp-link-deco-x10-3-pack-260", "View product");
  add("wide", 1, "Entrance control", "Control who walks in", "Speed gates for offices, gyms and busy receptions.", "zkteco-saturn-s1200-plus-519", "View product");
  add("support", 0, "Not sure what to buy?", "Talk to us on WhatsApp", "", null, "", "whatsapp");
  add("support", 1, "Already ordered?", "Track your order to the door", "", null, "", "/hardware/track");
  add("support", 2, "Run the whole shop", "DELVE POS software", "", null, "", "/software");
}

const g = globalThis as unknown as { __delveStore?: { db: DatabaseSync; stmts: Map<string, StatementSync>; inTx: boolean } };
function store() {
  if (g.__delveStore) return g.__delveStore;
  mkdirSync(dataDir(), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dataDir(), "store.db"), { timeout: 5000 });
  try {
    db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON;");
    const version = () => Number(db.prepare("PRAGMA user_version").get()!.user_version);
    if (version() > MIGRATIONS.length) throw new Error("store.db is newer than this DELVE release");
    for (let v = version(); v < MIGRATIONS.length; v++) {
      db.exec("BEGIN IMMEDIATE");
      try {
        if (version() <= v) { db.exec(MIGRATIONS[v].sql); MIGRATIONS[v].seed?.(db); db.exec(`PRAGMA user_version=${v + 1}`); }   // another process may have won the lock
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
    }
  } catch (e) { db.close(); throw e; }
  return g.__delveStore = { db, stmts: new Map(), inTx: false };
}
function stmt(sql: string) {
  const s = store();
  let q = s.stmts.get(sql);
  if (!q) { q = s.db.prepare(sql); s.stmts.set(sql, q); }
  return q;
}
type Row = Record<string, unknown>;
// Rows are copied into plain objects: SQLite's have no prototype, and React refuses to send those to the browser.
export const all = <T = Row>(sql: string, ...p: SQLInputValue[]) => stmt(sql).all(...p).map((r: object) => ({ ...r })) as T[];
export const get = <T = Row>(sql: string, ...p: SQLInputValue[]) => { const r = stmt(sql).get(...p); return (r && { ...r }) as T | undefined; };
export const run = (sql: string, ...p: SQLInputValue[]) => stmt(sql).run(...p);
/** Write transaction. Never await inside. */
export function tx<T>(fn: () => T): T {
  const s = store();
  if (s.inTx) return fn();
  s.db.exec("BEGIN IMMEDIATE"); s.inTx = true;
  try { const out = fn(); s.db.exec("COMMIT"); return out; }
  catch (e) { try { s.db.exec("ROLLBACK"); } catch { /* already rolled back */ } throw e; }
  finally { s.inTx = false; }
}
