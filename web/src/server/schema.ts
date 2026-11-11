// Migrations run in order, once each, tracked by PRAGMA user_version. Append only; never edit a shipped migration.
export const MIGRATIONS: string[] = [
  `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE businesses (
  id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  vertical TEXT NOT NULL CHECK (vertical IN ('restaurant','retail')),
  vatRatePercent INTEGER NOT NULL DEFAULT 18 CHECK (vatRatePercent BETWEEN 0 AND 30),
  tin TEXT, vrn TEXT, address TEXT, phone TEXT, receiptFooter TEXT,
  orderSeq INTEGER NOT NULL DEFAULT 0, receiptSeq INTEGER NOT NULL DEFAULT 0, createdAt INTEGER NOT NULL
);

CREATE TABLE staff (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL, username TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','cashier','waiter','kitchen')),
  active INTEGER NOT NULL DEFAULT 1, pinHash TEXT NOT NULL, createdAt INTEGER NOT NULL,
  UNIQUE (businessId, username)
);

CREATE TABLE sessions (
  tokenHash TEXT PRIMARY KEY, staffId TEXT NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  businessId TEXT NOT NULL, createdAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL
);
CREATE INDEX sessions_staff ON sessions(staffId);

CREATE TABLE login_failures (key TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX login_failures_key ON login_failures(key, at);

CREATE TABLE categories (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE products (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  categoryId TEXT NOT NULL REFERENCES categories(id), name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0), available INTEGER NOT NULL DEFAULT 1,
  needsPrep INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 1
);

-- 'active' is the entity field (in service); 'archived' is the DELETE state.
CREATE TABLE dining_tables (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL, seats INTEGER NOT NULL, zone TEXT, active INTEGER NOT NULL DEFAULT 1, archived INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  number INTEGER NOT NULL, type TEXT NOT NULL CHECK (type IN ('dine_in','takeaway','counter')),
  tableId TEXT REFERENCES dining_tables(id), staffId TEXT NOT NULL REFERENCES staff(id),
  customerName TEXT, note TEXT,
  status TEXT NOT NULL CHECK (status IN ('open','billing','paid','void')),
  total INTEGER NOT NULL DEFAULT 0, paid INTEGER NOT NULL DEFAULT 0,
  vatRate INTEGER,                      -- frozen when the order is paid
  createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, closedAt INTEGER, receiptNo INTEGER, voidReason TEXT,
  UNIQUE (businessId, number)
);
CREATE UNIQUE INDEX orders_receipt ON orders(businessId, receiptNo) WHERE receiptNo IS NOT NULL;
CREATE INDEX orders_status ON orders(businessId, status);
CREATE INDEX orders_created ON orders(businessId, createdAt);
CREATE INDEX orders_closed ON orders(businessId, closedAt);

CREATE TABLE order_items (
  id TEXT PRIMARY KEY, orderId TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  businessId TEXT NOT NULL, productId TEXT NOT NULL REFERENCES products(id),
  name TEXT NOT NULL, unitPrice INTEGER NOT NULL, qty INTEGER NOT NULL CHECK (qty >= 1), note TEXT,
  status TEXT NOT NULL CHECK (status IN ('draft','new','preparing','ready','served')),
  voided INTEGER NOT NULL DEFAULT 0, needsPrep INTEGER NOT NULL, sentAt INTEGER
);
CREATE INDEX order_items_order ON order_items(orderId);

CREATE TABLE payments (
  id TEXT PRIMARY KEY, orderId TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, businessId TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','mpesa','tigopesa','airtelmoney','halopesa','card')),
  amount INTEGER NOT NULL CHECK (amount > 0), reference TEXT, staffId TEXT NOT NULL, createdAt INTEGER NOT NULL
);
CREATE INDEX payments_order ON payments(orderId);

CREATE TABLE events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, businessId TEXT NOT NULL, type TEXT NOT NULL, entity TEXT NOT NULL,
  entityId TEXT NOT NULL, action TEXT, data TEXT, at INTEGER NOT NULL
);
CREATE INDEX events_business ON events(businessId, seq);
CREATE INDEX events_at ON events(at);

CREATE TABLE webhooks (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  url TEXT NOT NULL, events TEXT NOT NULL, secret TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, createdAt INTEGER NOT NULL
);

CREATE TABLE webhook_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT, webhookId TEXT NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
  businessId TEXT NOT NULL, eventSeq INTEGER NOT NULL, type TEXT NOT NULL, action TEXT, body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivered','failed')),
  attempts INTEGER NOT NULL DEFAULT 0, nextAttemptAt INTEGER NOT NULL, lastStatus INTEGER, lastError TEXT,
  createdAt INTEGER NOT NULL, deliveredAt INTEGER
);
CREATE INDEX deliveries_due ON webhook_deliveries(status, nextAttemptAt);
CREATE INDEX deliveries_hook ON webhook_deliveries(webhookId, id);
`,
  // v2: per-business payment channels, platform admin (suspend, last-seen, admin sessions)
  `
ALTER TABLE businesses ADD COLUMN suspended INTEGER NOT NULL DEFAULT 0;
ALTER TABLE businesses ADD COLUMN paymentMethods TEXT;   -- JSON array of enabled method ids in display order; NULL = all
ALTER TABLE staff ADD COLUMN lastSeenAt INTEGER;
CREATE TABLE admin_sessions (tokenHash TEXT PRIMARY KEY, createdAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL);
`,
];
