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
  // v3: order-level discounts (total = subtotal - discount; subtotal is derived from the items)
  `
ALTER TABLE orders ADD COLUMN discount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN discountReason TEXT;
`,
  // v4: books (SPEC §11). Line amounts are signed: debit > 0, credit < 0.
  `
ALTER TABLE businesses ADD COLUMN booksFrom TEXT;                                -- first day the books cover; NULL = not set up
ALTER TABLE businesses ADD COLUMN yearEndMonth INTEGER NOT NULL DEFAULT 12 CHECK (yearEndMonth BETWEEN 1 AND 12);
ALTER TABLE businesses ADD COLUMN incomeTaxPercent INTEGER NOT NULL DEFAULT 30 CHECK (incomeTaxPercent BETWEEN 0 AND 60);
ALTER TABLE businesses ADD COLUMN payrollCharges TEXT NOT NULL DEFAULT '{"paye":true,"nssf":true,"wcf":true,"sdl":true}';
ALTER TABLE businesses ADD COLUMN entrySeq INTEGER NOT NULL DEFAULT 0;
CREATE INDEX payments_business ON payments(businessId, createdAt);

CREATE TABLE accounts (
  businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, code TEXT NOT NULL, name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ASSET','LIABILITY','EQUITY','INCOME','EXPENSE')), line TEXT NOT NULL,
  contra INTEGER NOT NULL DEFAULT 0, system INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (businessId, code)
) WITHOUT ROWID;

CREATE TABLE entries (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  date TEXT NOT NULL, ref TEXT NOT NULL, memo TEXT NOT NULL, source TEXT NOT NULL, staffId TEXT,
  reversalOf TEXT UNIQUE REFERENCES entries(id), createdAt INTEGER NOT NULL, UNIQUE (businessId, ref)
);
CREATE INDEX entries_date ON entries(businessId, date);
CREATE TABLE entry_lines (
  entryId TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE, n INTEGER NOT NULL,
  businessId TEXT NOT NULL, code TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount <> 0), note TEXT,
  PRIMARY KEY (entryId, n), FOREIGN KEY (businessId, code) REFERENCES accounts(businessId, code) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE INDEX entry_lines_account ON entry_lines(businessId, code);

CREATE TABLE closed_months (
  id INTEGER PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, month TEXT NOT NULL,
  closedAt INTEGER NOT NULL, closedBy TEXT NOT NULL, reopenedAt INTEGER, reopenedBy TEXT
);
CREATE UNIQUE INDEX closed_months_live ON closed_months(businessId, month) WHERE reopenedAt IS NULL;

CREATE TABLE money_counts (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, account TEXT NOT NULL,
  date TEXT NOT NULL, expected INTEGER NOT NULL, counted INTEGER NOT NULL, note TEXT, entryId TEXT REFERENCES entries(id) ON DELETE CASCADE,
  staffId TEXT NOT NULL, createdAt INTEGER NOT NULL
);
CREATE INDEX money_counts_business ON money_counts(businessId, account, date);

CREATE TABLE suppliers (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL, phone TEXT, tin TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX suppliers_business ON suppliers(businessId);
CREATE TABLE bills (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  supplierId TEXT NOT NULL REFERENCES suppliers(id) ON DELETE CASCADE, number TEXT NOT NULL, date TEXT NOT NULL, dueDate TEXT,
  amount INTEGER NOT NULL CHECK (amount > 0), vat INTEGER NOT NULL DEFAULT 0, code TEXT NOT NULL, memo TEXT,
  entryId TEXT REFERENCES entries(id) ON DELETE CASCADE, createdAt INTEGER NOT NULL, UNIQUE (supplierId, number)   -- entryId NULL = opening bill
);
CREATE INDEX bills_business ON bills(businessId, date);
CREATE TABLE bill_payments (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  billId TEXT NOT NULL REFERENCES bills(id) ON DELETE CASCADE, date TEXT NOT NULL, account TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0), entryId TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE
);
CREATE INDEX bill_payments_bill ON bill_payments(billId);
CREATE INDEX bill_payments_entry ON bill_payments(entryId);
CREATE INDEX bills_entry ON bills(entryId);

CREATE TABLE stock_items (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, name TEXT NOT NULL, unit TEXT NOT NULL,
  cost INTEGER NOT NULL DEFAULT 0 CHECK (cost >= 0), reorder INTEGER, productId TEXT REFERENCES products(id), perSale INTEGER NOT NULL DEFAULT 1000,
  salesFrom INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1   -- salesFrom: linked sales closed before this are already in stock_moves
);
CREATE INDEX stock_items_business ON stock_items(businessId);
CREATE INDEX stock_items_product ON stock_items(productId);
CREATE TABLE stock_moves (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  itemId TEXT NOT NULL REFERENCES stock_items(id) ON DELETE CASCADE, date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('receive','waste','use','count','sold')), qty INTEGER NOT NULL,   -- thousandths, signed (+ in, - out)
  cost INTEGER, prevCost INTEGER, note TEXT,          -- prevCost: the item's average cost before this receipt (restored if it is reversed)
  entryId TEXT REFERENCES entries(id) ON DELETE CASCADE, staffId TEXT NOT NULL, createdAt INTEGER NOT NULL
);
CREATE INDEX stock_moves_item ON stock_moves(itemId, date);
CREATE INDEX stock_moves_business ON stock_moves(businessId, date);
CREATE INDEX stock_moves_entry ON stock_moves(entryId);
CREATE TABLE stock_counts (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, date TEXT NOT NULL,
  value INTEGER NOT NULL, note TEXT, entryId TEXT REFERENCES entries(id) ON DELETE CASCADE, staffId TEXT NOT NULL, createdAt INTEGER NOT NULL
);

CREATE INDEX stock_counts_business ON stock_counts(businessId, date);

CREATE TABLE employees (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, name TEXT NOT NULL, job TEXT, phone TEXT,
  tin TEXT, nssfNo TEXT, payTo TEXT, salary INTEGER NOT NULL CHECK (salary >= 0), paye INTEGER NOT NULL DEFAULT 1, nssf INTEGER NOT NULL DEFAULT 1,
  startedOn TEXT NOT NULL, leftOn TEXT
);
CREATE INDEX employees_business ON employees(businessId);
CREATE TABLE absences (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  employeeId TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE, fromDate TEXT NOT NULL, toDate TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('annual','sick','maternity','unpaid','other')), paid INTEGER NOT NULL, note TEXT
);
CREATE INDEX absences_employee ON absences(employeeId);
CREATE TABLE payroll_runs (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, month TEXT NOT NULL, account TEXT NOT NULL,
  entryId TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE, createdAt INTEGER NOT NULL
);
CREATE TABLE payslips (
  employeeId TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE, month TEXT NOT NULL,
  runId TEXT NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE, businessId TEXT NOT NULL,
  salary INTEGER NOT NULL, unpaidDays INTEGER NOT NULL, cut INTEGER NOT NULL, bonus INTEGER NOT NULL, gross INTEGER NOT NULL,
  nssfEmployee INTEGER NOT NULL, taxable INTEGER NOT NULL, paye INTEGER NOT NULL, advance INTEGER NOT NULL, net INTEGER NOT NULL,
  nssfEmployer INTEGER NOT NULL, wcf INTEGER NOT NULL, sdl INTEGER NOT NULL, PRIMARY KEY (employeeId, month)
);
CREATE INDEX payslips_business ON payslips(businessId, month);
CREATE INDEX payslips_run ON payslips(runId);

CREATE TABLE assets (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, name TEXT NOT NULL, code TEXT NOT NULL,
  cost INTEGER NOT NULL CHECK (cost > 0), residual INTEGER NOT NULL DEFAULT 0, boughtOn TEXT NOT NULL, months INTEGER NOT NULL CHECK (months > 0),
  openingDepreciation INTEGER NOT NULL DEFAULT 0, entryId TEXT REFERENCES entries(id) ON DELETE CASCADE,   -- NULL = already in the books
  disposedOn TEXT, proceeds INTEGER, disposalEntryId TEXT REFERENCES entries(id)
);
CREATE INDEX assets_business ON assets(businessId);
CREATE TABLE depreciations (
  assetId TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE, month TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0),
  entryId TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE, PRIMARY KEY (assetId, month)
);
CREATE INDEX depreciations_entry ON depreciations(entryId);

CREATE TABLE vat_returns (
  businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, month TEXT NOT NULL, outputVat INTEGER NOT NULL, inputVat INTEGER NOT NULL,
  entryId TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE, PRIMARY KEY (businessId, month)
);
`,
  // v5: accountant role (staff rebuilt: SQLite cannot alter a CHECK), HR attendance, bank statement lines (SPEC §11, §12)
  `
CREATE TABLE staff_v5 (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL, username TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','accountant','cashier','waiter','kitchen')),
  active INTEGER NOT NULL DEFAULT 1, pinHash TEXT NOT NULL, createdAt INTEGER NOT NULL, lastSeenAt INTEGER,
  UNIQUE (businessId, username)
);
INSERT INTO staff_v5 (id, businessId, name, username, role, active, pinHash, createdAt, lastSeenAt)
  SELECT id, businessId, name, username, role, active, pinHash, createdAt, lastSeenAt FROM staff;
DROP TABLE staff;
ALTER TABLE staff_v5 RENAME TO staff;

ALTER TABLE employees ADD COLUMN staffId TEXT REFERENCES staff(id);       -- the till login that clocks in for this person
CREATE UNIQUE INDEX employees_staff ON employees(staffId) WHERE staffId IS NOT NULL;

CREATE TABLE attendance (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  employeeId TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  date TEXT NOT NULL,                                                  -- EAT day of inAt
  inAt INTEGER NOT NULL, outAt INTEGER, note TEXT,
  source TEXT NOT NULL CHECK (source IN ('clock','manual')), byStaffId TEXT NOT NULL,
  createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, CHECK (outAt IS NULL OR outAt > inAt)
);
CREATE INDEX attendance_business ON attendance(businessId, date);
CREATE INDEX attendance_employee ON attendance(employeeId, inAt);
CREATE UNIQUE INDEX attendance_open ON attendance(employeeId) WHERE outAt IS NULL;

CREATE TABLE bank_lines (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  account TEXT NOT NULL, date TEXT NOT NULL, description TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount <> 0),                         -- signed: + paid in, - paid out
  ref TEXT, fingerprint TEXT NOT NULL,                                 -- date|amount|description|nth: a re-import skips it
  entryId TEXT REFERENCES entries(id), lineN INTEGER,                  -- the ledger line it is ticked against
  ignored INTEGER NOT NULL DEFAULT 0, staffId TEXT NOT NULL, importedAt INTEGER NOT NULL,
  UNIQUE (businessId, account, fingerprint)
);
CREATE INDEX bank_lines_account ON bank_lines(businessId, account, date);
CREATE UNIQUE INDEX bank_lines_match ON bank_lines(entryId, lineN) WHERE entryId IS NOT NULL;
`,
  // v6: staff portal, clock-only sessions, assigned shifts and leave decisions
  `
ALTER TABLE employees ADD COLUMN email TEXT;
ALTER TABLE sessions ADD COLUMN clockOnly INTEGER NOT NULL DEFAULT 0;
CREATE TABLE shifts (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  employeeId TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  startsAt INTEGER NOT NULL, endsAt INTEGER NOT NULL, note TEXT, byStaffId TEXT NOT NULL,
  CHECK (endsAt > startsAt AND endsAt - startsAt <= 86400000)
);
CREATE INDEX shifts_person ON shifts(businessId, employeeId, startsAt);
CREATE INDEX shifts_business ON shifts(businessId, startsAt);
CREATE TABLE leave_requests (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  employeeId TEXT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  requestedBy TEXT NOT NULL, createdAt INTEGER NOT NULL,
  fromDate TEXT NOT NULL, toDate TEXT NOT NULL, kind TEXT NOT NULL, note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','declined')),
  decidedBy TEXT, decidedAt INTEGER, reply TEXT,
  absenceId TEXT UNIQUE REFERENCES absences(id) ON DELETE SET NULL,
  CHECK (toDate >= fromDate)
);
CREATE INDEX leave_person ON leave_requests(businessId, employeeId, fromDate);
CREATE INDEX leave_queue ON leave_requests(businessId, status, createdAt);
`,
  // v7: one-time web activation. The raw credential is never stored.
  `
CREATE TABLE activation (
  staffId TEXT PRIMARY KEY REFERENCES staff(id) ON DELETE CASCADE,
  digest TEXT UNIQUE NOT NULL, expiresAt INTEGER NOT NULL
);
`,
  // v8: floor plan. Middle of the table in centimetres from the top left of its zone; NULL = never placed.
  `
ALTER TABLE dining_tables ADD COLUMN posX INTEGER;
ALTER TABLE dining_tables ADD COLUMN posY INTEGER;
ALTER TABLE dining_tables ADD COLUMN rotation INTEGER NOT NULL DEFAULT 0;
ALTER TABLE dining_tables ADD COLUMN shape TEXT;
`,
  // v9: a business's own dish photographs. products.picture changes with every new photograph; the bytes stay out of snapshots and events.
  `
ALTER TABLE products ADD COLUMN picture TEXT;
CREATE TABLE product_pictures (
  productId TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  data BLOB NOT NULL, small BLOB NOT NULL, createdAt INTEGER NOT NULL
);
`,
  // v10: landmarks of the floor plan (counter, bar, kitchen, entrance, toilets) as a JSON list; NULL = none drawn yet.
  `
ALTER TABLE businesses ADD COLUMN floorMarks TEXT;
`,
  // v11: deliveries. businesses.delivery = areas with their fee, and riders; orders.delivery = where, who carries it, and when. Both JSON, NULL = none.
  `
ALTER TABLE businesses ADD COLUMN delivery TEXT;
ALTER TABLE orders ADD COLUMN delivery TEXT;
-- A rider's private link (only its digest is kept) and the last place their phone reported. One row each: no trail is stored.
CREATE TABLE rider_links (riderId TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, digest TEXT NOT NULL UNIQUE, createdAt INTEGER NOT NULL);
CREATE TABLE rider_places (riderId TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, lat REAL NOT NULL, lng REAL NOT NULL, accuracy INTEGER, at INTEGER NOT NULL);
`,
  // v12: the café's local relay, as JSON {url, v, secret}; NULL = none. The secret never leaves the server after it is made.
  `
ALTER TABLE businesses ADD COLUMN relay TEXT;
`,
  // v13: Pay Match. A request is money asked for, never money; money_in is what a provider reported, one row per transaction id. payKey signs those reports; NULL = off.
  `
ALTER TABLE businesses ADD COLUMN payKey TEXT;
CREATE TABLE pay_requests (
  id TEXT PRIMARY KEY, orderId TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE, businessId TEXT NOT NULL, method TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0), staffId TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done','cancelled')), createdAt INTEGER NOT NULL, closedAt INTEGER
);
CREATE INDEX pay_requests_order ON pay_requests(orderId, status);
CREATE TABLE money_in (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL, method TEXT NOT NULL, reference TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0),
  account TEXT, payer TEXT, paidAt INTEGER, at INTEGER NOT NULL, repeats INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','matched','dismissed')), orderId TEXT REFERENCES orders(id) ON DELETE SET NULL, note TEXT,
  UNIQUE (businessId, method, reference)
);
CREATE INDEX money_in_status ON money_in(businessId, status, at);
`,
  // v14: Kitchen Pulse. readyAt = when a dish was finished (NULL for older ones); orders.promise = the time a person told the guest; pulse = the rule's numbers, NULL = off. The last three are JSON.
  `
ALTER TABLE order_items ADD COLUMN readyAt INTEGER;
CREATE INDEX order_items_ready ON order_items(businessId, sentAt) WHERE readyAt IS NOT NULL;
ALTER TABLE orders ADD COLUMN promise TEXT;
ALTER TABLE businesses ADD COLUMN pulse TEXT;
ALTER TABLE businesses ADD COLUMN kitchenDelays TEXT;
`,
  // v15: Connect. businesses.connect = {key, shop} as JSON, NULL = off. A visit is one opened guest page; only the digest of its key is kept. thread = a visit's id, or a staff room. Kept 30 days.
  `
ALTER TABLE businesses ADD COLUMN connect TEXT;
CREATE TABLE guest_visits (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, digest TEXT UNIQUE NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('table','shop','order')),
  tableId TEXT, orderId TEXT REFERENCES orders(id) ON DELETE SET NULL, name TEXT, phone TEXT, draft TEXT, createdAt INTEGER NOT NULL, closedAt INTEGER
);
CREATE INDEX guest_visits_recent ON guest_visits(businessId, createdAt);
CREATE TABLE guest_messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, businessId TEXT NOT NULL, thread TEXT NOT NULL, staffId TEXT, kind TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL, readAt INTEGER
);
CREATE INDEX guest_messages_thread ON guest_messages(thread, seq);
CREATE TABLE room_reads (staffId TEXT NOT NULL, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, thread TEXT NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (staffId, thread));
`,
  // v16: Service Desk. One guest's problem and who has it. The guest's own words go after 30 days with the conversation; the rest stays for the figures.
  `
CREATE TABLE issues (
  id TEXT PRIMARY KEY, businessId TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, visitId TEXT REFERENCES guest_visits(id) ON DELETE SET NULL, orderId TEXT REFERENCES orders(id) ON DELETE SET NULL, tableId TEXT,
  kind TEXT NOT NULL, item TEXT, text TEXT, lang TEXT NOT NULL DEFAULT 'en', status TEXT NOT NULL CHECK (status IN ('open','working','solved','closed')),
  ownerId TEXT, byStaffId TEXT, createdAt INTEGER NOT NULL, answeredAt INTEGER, solvedAt INTEGER, solvedBy TEXT, happyAt INTEGER, reopened INTEGER NOT NULL DEFAULT 0, reopenedAt INTEGER, fix TEXT, note TEXT
);
CREATE INDEX issues_recent ON issues(businessId, createdAt);
CREATE INDEX issues_visit ON issues(visitId);
`,
  // v17: Delve AI. claude = the owner lets Claude (Anthropic) answer; only then do figures leave this server.
  `
ALTER TABLE businesses ADD COLUMN claude INTEGER NOT NULL DEFAULT 0;
`,
];
