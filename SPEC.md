# DELVE POS — Contract (v1)

Single source of truth for **backend (Next.js)**, **web back-office (Next.js)** and **Android (Kotlin/Compose)**.
If code and this file disagree, fix the code — or change this file first and say so.

Layout: `web/` (Next.js: API + back-office) · `android/` (Kotlin app).

## 1. Principles
- **One server, thin clients.** Server is the source of truth. Clients are offline-first (Android) and refresh live from the change stream.
- **Modular by vertical.** Business has a `vertical`; the server derives `modules`; clients render only those modules. New customer type = new preset in `web/src/server/verticals.ts`, not new code paths.
- **Lean.** No ORM, no DI framework, no state libs beyond what is named here. Single Node process, SQLite (WAL).
- **Tanzania:** currency `TZS` (integer, no decimals), timezone `Africa/Dar_es_Salaam` (UTC+3, no DST), VAT inclusive, languages `sw` + `en`, mobile money.

## 2. Conventions
- Base path `/api/v1`, JSON, **camelCase**. Errors: `{ "error": "<code>", "message": "<human>" }` with 400 `invalid`, 401 `unauthorized`, 403 `forbidden`, 404 `not_found`, 409 (specific code), 422 `invalid`, 429 `rate_limited`.
- IDs: UUID v4 strings. **Clients generate IDs** for orders, order items, payments (idempotency: re-POSTing an existing id returns the existing resource, status 200, no side effects). Server generates IDs for businesses, webhooks.
- Time: epoch **milliseconds** (integer). Money: integer TZS.
- Auth: `Authorization: Bearer <token>` or cookie `delve_session` (httpOnly; set by login for browsers). Tokens are random 32 bytes (base64url), stored hashed (sha256) in `sessions`, 30-day expiry.
- Validation with zod on every body. Never trust client totals/prices/roles.

## 3. Money, VAT, rounding (identical on server, web, Android)
- `lineTotal = unitPrice * qty` (non-voided items only). `subtotal = Σ lineTotal`. `total = subtotal - discount`.
- **Discounts (order level):** `discount` is an integer TZS amount, `0 ≤ discount ≤ subtotal`; the server clamps it to `subtotal` whenever items change. Set with `POST /orders/:id/discount` (cashier/manager/owner) on `open`/`billing` orders before any payment exists. Percent presets on clients compute `amount = round(subtotal * pct / 100)` (half up) and then send the amount. VAT is computed on `total` (what the customer pays). Receipts show Subtotal / Discount / Total only when `discount > 0`; everywhere else `total` is the figure shown and counted as gross, and reports also show the discounted amount.
- Prices are **VAT-inclusive**. `vat = floor((2*total*rate + (100+rate)) / (2*(100+rate)))` (round half up, integers only), `net = total - vat`. `rate = business.vatRatePercent` (0 ⇒ vat 0).
- Test vectors (rate 18): total 11800→vat 1800 · 1000→153 · 5500→839 · 2500→381 · 0→0 · 1→0 · 3→0 · 4→1 (rate 0: always 0).
- `paid = Σ payments.amount`; `balance = max(0, total - paid)`; `change = max(0, paid - total)`.
- Payment methods (stable ids): `cash`, `mpesa`, `tigopesa` (label "Tigo Pesa / Mixx by Yas"), `airtelmoney`, `halopesa`, `card`. Mobile money/card `reference` = transaction id typed by the cashier (no provider integration in v1). Non-cash `amount` must be ≤ remaining balance (409 `overpay`); cash may exceed (change).
- **Payment channels per business:** `business.paymentMethods` = the enabled methods in display order (default: all six; never empty). Clients offer only these; the server rejects a payment with a disabled method (409 `method_disabled`). Disabling a method never hides it on existing payments. Every paid order shows its mode(s) of payment wherever it is listed (order lists, order detail, receipt, reports).

## 4. Entities
```
Business   { id, code, name, vertical: "restaurant"|"retail", currency:"TZS", timezone:"Africa/Dar_es_Salaam",
             vatRatePercent: int(0..30, default 18), tin?, vrn?, address?, phone?, receiptFooter?,
             modules: ("waiter"|"counter"|"kitchen")[],  // derived from vertical, read-only
             paymentMethods: PaymentMethod[]             // enabled channels (§3) }
Staff      { id, name, username, role: "owner"|"manager"|"accountant"|"cashier"|"waiter"|"kitchen", active }   // pin never returned
Category   { id, name, sort }
Product    { id, categoryId, name, price, available, needsPrep }   // needsPrep=false (drinks, packaged) skips kitchen
Table      { id, name, seats, zone? , active }                      // only for verticals that have "waiter"
Order      { id, number, type: "dine_in"|"takeaway"|"counter", tableId?, staffId, customerName?, note?,
             status: "open"|"billing"|"paid"|"void", items: OrderItem[], payments: Payment[],
             subtotal, discount, discountReason?, total, vat, paid, createdAt, updatedAt, closedAt?, receiptNo?, voidReason? }
OrderItem  { id, productId, name, unitPrice, qty, note?, status: "draft"|"new"|"preparing"|"ready"|"served", voided, sentAt? }
Payment    { id, method, amount, reference?, staffId, createdAt }
```
- `number`: per-business sequence assigned by the server on creation. `receiptNo`: per-business sequence assigned when the order becomes `paid` (format shown to users: `R-000123`; stored as int).
- `name`/`unitPrice` on OrderItem are snapshots taken by the server at add-time.
- Multiple open orders per table are allowed (separate checks). Table state is derived by clients: *free* (no open/billing order), *occupied* (open), *billing* (any billing).
- Verticals (`web/src/server/verticals.ts`): `restaurant` → modules `["waiter","counter","kitchen"]`, tables enabled · `retail` → `["counter"]`, no tables, order type `counter` only.
- Role → visible modules: waiter→`waiter`; cashier→`counter`; kitchen→`kitchen`; manager/owner→all of the business's modules; accountant→none. Back-office (web) is for owner, manager and accountant.
- **Accountant**: web back-office only (Android shows "no modules"). Reads orders and reports; works the books (§11) and HR (§12) with the owner's powers there (set-up, settings, close and reopen a month); cannot sell, void, change the menu, tables, staff, settings or webhooks. Only an owner creates or changes an accountant account. Route role sets: `BOOKS` = owner, manager, accountant; `BOOK_OWNERS` = owner, accountant.

## 5. Endpoints (role in brackets; owner ⊃ manager ⊃ cashier/waiter/kitchen for admin things only)
**Auth / identity**
- `POST /auth/login {businessCode, username, pin}` → `{token, staff, business}` (+ sets cookie). PIN = 4–8 digits, stored with scrypt/bcrypt-class hash. Rate limit: 5 failures / 15 min per (businessCode+username) and per IP → 429. Same error for unknown business/user/bad PIN.
- `POST /auth/logout` · `GET /me` → `{staff, business}`
- `POST /businesses` (header `x-provision-key` must equal env `PROVISION_KEY`; constant-time compare) `{name, vertical, owner:{name, username, pin}, sampleData?: bool}` → `{business, token}`; generates a 6-char uppercase business `code` (no 0/O/1/I). `sampleData` seeds a sample menu (+ tables for restaurant).
**Sync** [any staff]
- `GET /snapshot` → `{seq, serverTime, business, staff, categories, products, tables, orders}` — `orders` = all `open`/`billing` orders + `paid`/`void` orders closed since 00:00 EAT today. `seq` is read in the **same DB transaction** as the data. Staff list only for owner/manager; others get just themselves.
- `GET /events?since=N` → **SSE** (`text/event-stream`): each message `id: <seq>`, `event: change`, `data: <ChangeEvent JSON>`; `retry: 3000`; comment heartbeat `: ping` every 15 s; honors `Last-Event-ID`. If `Accept: application/json` or `?format=json` → `{events:[…], seq}` (max 500 per call). If `since` is older than retention (7 days) → `410 {error:"gone"}` ⇒ client re-snapshots. Only the caller's business events.
  `ChangeEvent { seq, type: "<entity>.upserted"|"<entity>.deleted", entity: "order"|"product"|"category"|"table"|"staff"|"business", id, action?, data|null, at }`
  `action` (orders only): `created|items_added|item_updated|sent|item_status|billing|discount|payment|paid|voided`.
  Clients apply `upserted` by replacing the entity with `data`, `deleted` by removing it. Events are emitted **in the same transaction** as the mutation; the in-process hub is notified after commit.
**Catalog** [manager+] (upsert by client id; `DELETE` = archive → `*.deleted` event, never hard-deletes things referenced by orders)
- `PUT /categories/:id` · `DELETE /categories/:id` · `PUT /products/:id` · `DELETE /products/:id` · `PUT /tables/:id` · `DELETE /tables/:id` · `PUT /staff/:id` (`pin` optional on update, required on create) · `DELETE /staff/:id` (deactivate, revoke sessions; cannot delete self or last owner)
- `PATCH /business` [owner/manager] `{name?, tin?, vrn?, address?, phone?, receiptFooter?, vatRatePercent?, paymentMethods?: PaymentMethod[] (1..6, unique)}`
**Orders** (all return the full `Order`; every mutation is atomic and emits an `order.upserted` event with the `action`)
- `POST /orders {id, type, tableId?, customerName?, note?, items:[{id, productId, qty, note?}]}` → 201 (200 if id exists) [waiter, cashier, manager, owner]. Validates type/table against the vertical; `dine_in` requires `tableId`.
- `POST /orders/:id/items {items:[{id, productId, qty, note?}]}` — adds draft items; if order was `billing` it returns to `open`; 409 `order_closed` if paid/void; 409 `product_unavailable`.
- `PATCH /orders/:id/items/:itemId {qty?, note?, voided?}` — waiter/cashier: **draft items only** (else 403 `forbidden`); manager/owner: any non-served item. `qty` ≥ 1.
- `POST /orders/:id/send` — all draft non-voided items → `new` (needsPrep) or `served` (not needsPrep). 409 if nothing to send.
- `POST /orders/:id/items/:itemId/status {status}` — `preparing`/`ready` [kitchen, manager, owner]; `served` [waiter, cashier, manager, owner]; forward transitions only (new→preparing→ready→served; skipping allowed forward).
- `POST /orders/:id/bill` — `open`→`billing` [waiter+].
- `POST /orders/:id/discount {amount: int ≥ 0, reason?: ≤100 chars}` [cashier, manager, owner] — replaces the order discount (`0` clears it and the reason). 409 `order_closed` if paid/void, 409 `has_payments` if any payment exists, 422 if `amount > subtotal`. Action `discount`.
- `POST /orders/:id/payments {id, method, amount, reference?}` [cashier, manager, owner]. Auto-sends remaining drafts. When `paid ≥ total` and `total > 0`: status `paid`, `closedAt`, `receiptNo` assigned, action `paid`. 409 `order_closed`, `overpay`, `empty_order`.
- `POST /orders/:id/void {reason?}` [manager, owner]; 409 `has_payments` if any payment exists.
- `GET /orders/:id` · `GET /orders?status=&from=&to=&method=&limit=` (`method` = orders having a payment by that method; history, newest first, limit ≤ 200) [any staff; waiters see only their own].
- `GET /orders/:id/receipt` → `{business:{name,tin?,vrn?,address?,phone?,receiptFooter?}, receiptNo, number, issuedAt, tableName?, staffName, lines:[{name,qty,unitPrice,lineTotal}], subtotal, discount, discountReason?, total, vat, net, vatRatePercent, payments, change}` (only `paid` orders; else 409 `not_paid`).
**Reports** [owner, manager, accountant]: `GET /reports/summary?from=&to=` (EAT-day bounds, max 93 days) → `{orders, gross, vat, net, discounts, byMethod:{method:amount}, byDay:[{date:"YYYY-MM-DD", orders, gross}], topProducts:[{productId,name,qty,amount}] (top 10), byStaff:[{staffId,name,orders,gross}]}` — counts `paid` orders only; `gross` = Σ `total` (after discount), `discounts` = Σ `discount`. The web Reports page renders every section (tiles, by day, by method, top products, by staff).
**Webhooks (outbound)** [owner/manager]
- `GET /webhooks` · `POST /webhooks {url, events?: string[] (default ["*"])}` → `{id, url, events, active, secret}` (**secret shown once**, 32 random bytes hex) · `DELETE /webhooks/:id` · `GET /webhooks/:id/deliveries` (last 50).
- `events` entries match `type` (`order.upserted`), `type:action` (`order.upserted:paid`) or `*`.
- Delivery: `POST <url>` body = `{id:"evt_<seq>", seq, type, action, businessId, at, data}`, headers `X-Delve-Event`, `X-Delve-Timestamp` (ms), `X-Delve-Signature: sha256=<hex HMAC-SHA256(secret, "<timestamp>.<rawBody>")>`, `User-Agent: DELVE-POS/1`. 2xx = delivered; otherwise retry with backoff 5s, 30s, 2m, 10m, 1h, 6h then `failed`. Persisted (survives restart), 5 s timeout, no redirects followed.
- **SSRF guard**: https only (http allowed only when `NODE_ENV!=production` or `ALLOW_INSECURE_WEBHOOKS=1`); resolve host and reject loopback/private/link-local/metadata ranges (unless `ALLOW_PRIVATE_WEBHOOKS=1` for dev).
**Platform admin** (DELVE staff, not tenants; all under `/admin`, cookie `delve_admin` — httpOnly, SameSite=Strict, 12 h, random 32-byte token stored hashed in `admin_sessions`; same-origin check on writes)
- Enabled only when env `ADMIN_KEY` is set (else 403). `POST /admin/login {key}` (constant-time compare; 20 failures / 15 min → 429) · `POST /admin/logout`.
- `GET /admin/overview` → `{serverTime, unavailable, totals:{businesses, suspended, staff, online}, businesses:[{id, code, name, vertical, mode, status, suspended, blocked, expiresAt, graceUntil, createdAt, staff, online, lastActivityAt?}]}` (`lastActivityAt` = staff last seen). **Sales are private to the business: no admin endpoint returns orders, totals, takings or order activity.**
- `GET /admin/businesses/:id` → `{business (overview row + tin?, phone?, address?, vatRatePercent, paymentMethods), staff:[{id, name, username, role, active, lastSeenAt?, online}], payments:[{id, at, amount, paidUntil, note}] (what the business paid DELVE)}`.
- `POST /admin/businesses` = same body/result as `POST /businesses` without the provision key · `PATCH /admin/businesses/:id {suspended?, expiresAt?, mode?}` · `POST /admin/businesses/:id/payments {id, amount, paidUntil, note?, resume?}` (moves `expiresAt`; idempotent by `id`; `resume` lifts a manual suspension) · `DELETE /admin/businesses/:id/payments/:payment` · `POST /admin/businesses/:id/staff/:staffId/pin {pin}` (support reset; revokes that staff's sessions).
- **Suspended business:** login → 403 `suspended`; existing sessions are rejected with 403 `suspended` on every route (SSE streams end at the next heartbeat). Data is kept; un-suspending restores access.
- `online` = staff seen in the last 2 minutes. `staff.lastSeenAt` is touched on authenticated requests and SSE heartbeats, at most once a minute; never exposed to tenants.
**Health**: `GET /health` → `{ok:true}` (no auth).

## 6. Realtime & sync behavior
- Server: SQLite table `events(seq INTEGER PRIMARY KEY AUTOINCREMENT, businessId, type, entity, entityId, action, data JSON, at)`. In-process hub (use `globalThis` singleton — Next bundles route handlers separately!) fans out to SSE subscribers after commit. Retention 7 days. Single Node process (`next start`); scaling out would need Postgres LISTEN/NOTIFY — out of scope.
- **Android**: Room is the UI's only source. `SyncEngine`: (1) on login/app start/410 → `GET /snapshot` and replace local state, remember `seq`; (2) open SSE `events?since=seq` with exponential backoff (1s→30s) reconnect, apply events in order, persist `seq`; (3) **outbox**: every mutation first applies optimistically to Room and enqueues the HTTP request (method, path, body, createdAt) in an `outbox` table; a flusher sends in order, on 2xx removes, on network/5xx/408/429 keeps and retries with backoff, on other 4xx marks `failed` (visible banner, user can discard) and the next snapshot corrects local state. 401 → force re-login (keep outbox). Server events overwrite optimistic state (server wins).
- **Web**: pages fetch via `/api/v1`, subscribe to `/events` (EventSource, cookie auth) and refetch/patch on each event — no polling except reconnect catch-up.

## 7. Security baseline
- Every route checks session → business scope → role. All SQL parameterized. Response never includes pin hashes/token hashes/webhook secrets (after create).
- Login rate limit (see above). Provision key required for business creation. Security headers via `next.config`. CORS: none needed (same-origin web; Android is not a browser).
- Android: release builds HTTPS only (`usesCleartextTraffic` only in debug, for emulator `http://10.0.2.2:3000`); token in `EncryptedSharedPreferences`/Keystore-backed storage (or DataStore + Keystore AES) — not plain prefs.

## 8. Demo data (`npm run seed` in `web/`, dev only; idempotent)
Business code `DEMO`, restaurant, VAT 18, TIN `123-456-789` (fake). Staff (username/pin): `owner/111111`, `manager/222222`, `cashier/333333`, `waiter1/444444`, `waiter2/555555`, `kitchen/666666`. 8 tables (T1–T6 zone "Ndani", V1–V2 zone "Nje"). Menu (TZS): Vyakula—Chips Kuku 8,000 · Ugali Nyama 7,000 · Wali Maharage 4,500 · Pilau 6,000 · Samaki Choma 15,000 · Mishkaki 5,000; Vinywaji (needsPrep=false)—Soda 1,500 · Maji 1,000 · Kilimanjaro Lager 3,000 · Serengeti 3,000 · Juisi ya Embe 3,500; Kahawa/Chai—Chai ya Maziwa 1,500 (needsPrep=true). A second business code `DUKA` (retail, no tables) with 5 products and `owner/111111`.
Also `PROVISION_KEY` default for dev in `.env.example` only.

## 9. Branding & UX
DELVE palette (dark-first): Delve Teal `#00989B` (action/live), Abyss `#00181A` (base), Deep Current `#00585A`, Mist Grey `#DCDEDD`, Signal Grey `#99A2A1`; status warn `#D9A441`, critical `#D27979`; surface `#041F21`, raised `#0A2B2D`. Rounded geometry (16–20 dp), large touch targets (≥48 dp), money shown as `TZS 12,500` (grouping `,`). **Themes** (per device, chosen in Settings; web `localStorage` key `delve_theme`, Android preferences; default `carbon`; `system` = `mist` when the OS is light, else `carbon`):

| token | `carbon` (Carbon/Abyss) | `deep` (Deep Teal) | `steel` (Steel) | `mist` (Mist, light) |
|---|---|---|---|---|
| background | `#00181A` | `#00383A` | `#14191A` | `#E9EBEA` |
| surface | `#041F21` | `#004749` | `#1C2223` | `#FFFFFF` |
| raised | `#0A2B2D` | `#00585A` | `#262E2F` | `#F3F5F4` |
| line | `#12403F` | `#0B7275` | `#364142` | `#C5CBCA` |
| text | `#DCDEDD` | `#F1F3F2` | `#DCDEDD` | `#00181A` |
| muted | `#99A2A1` | `#B4C4C3` | `#99A2A1` | `#4F5B5A` |
| accent (fills) | `#00989B` | `#19B5B8` | `#00989B` | `#007A7D` |
| accent-hi (accent text, hover, focus) | `#19B5B8` | `#5ED6D8` | `#19B5B8` | `#00585A` |
| on-accent (text on accent/critical fills) | `#00181A` | `#00181A` | `#00181A` | `#FFFFFF` |
| warn / critical | `#D9A441` / `#D27979` | `#E3BC72` / `#E7B7B7` | `#D9A441` / `#D58383` | `#795500` / `#A23535` |

Text pairs must clear WCAG AA (4.5:1). Receipts stay black-on-white in every theme. **Kitchen alert:** kitchen boards (web and Android) play a short sound when a ticket enters `new` after the board has loaded; a mute toggle on the board is persisted per device (web `localStorage` `delve_kitchen_sound`, Android preferences; default on). **Day summary (Android counter, Today tab):** "Share summary" shares plain text — business name, EAT date, paid orders, gross, VAT, discounts, takings per method (same change-netting rule as reports). POS screens must work one-handed on a phone and on a 7–10" tablet. Android strings in `values/` (en) and `values-sw/` (sw) — all user-visible text; web back-office and admin console English only in v1.

## 10. Explicitly out of scope for v1 (do not build; mention in README)
TRA fiscal integration (EFD/VFD — internal receipts only, **not** tax-authority receipts), direct mobile-money/card API integration, Bluetooth ESC/POS printing (receipt share-as-text on Android + printable web page instead), hotel & industrial verticals, split-item bill splitting, multi-branch.

## 11. Books (accounting, purchasing, stock, payroll, assets)
One double-entry ledger per business. **Every figure in every statement is the sum of posted lines; nothing is typed into a report.** Server: `web/src/server/books/*`. Web only (owner/manager); Android is unaffected. Books data is **never** written to `events`/webhooks (every staff member can read those).

**Conventions.** Dates are EAT calendar days `YYYY-MM-DD`, months `YYYY-MM`. Money: integer TZS, ≤ 10¹¹. Line `amount` is **signed: debit > 0, credit < 0**; an entry's lines sum to 0, ≥ 2 lines, no zero line. Quantities are integer **thousandths** of a unit (1.5 kg = 1500). Clients generate the `id` of everything they create; re-POSTing an id returns the existing thing (200, no side effects); another business's id → 409 `id_conflict`. Errors as §2 plus 409 `books_not_set_up`, 409 `month_closed`, 422 `invalid` (future date, before `booksFrom`, unbalanced, unknown/inactive account).
**Entry rules** (enforced only in `postEntry`): date ≤ today (EAT), ≥ `booksFrom`, month not closed; accounts exist and are active. Entries are never edited or deleted; they are reversed. Ledger and register rows are written in **one transaction**.
**Reversal** `POST /books/entries/:id/reverse {id, reason}`: mirror entry, also undoes the register row behind it (bill, payment, payroll run, depreciation, asset, disposal, stock moves, money count, VAT return). Dated the original's date while that month is open; if closed, dated today, and refused (409 `month_closed`) for register-backed entries. Refused (409 `not_reversible`) for `sales`, `opening`, `reversal`, already reversed, or when something still stands on it (bill with payments, asset with depreciation or disposal).
**Chart.** Default chart in `books/chart.ts` (codes follow Emwani: 1000 bank, 1010 cash, 1020 petty, 103x mobile money, 1040 card, 1100 stock, 15x0 cost / 15x5 depreciation, 2000 suppliers, 2050 part-payments, 21xx statutory, 2140/2145 VAT, 2147 VAT owed, 2150 income tax, 2060/2200 loans, 3000/3100/3200 equity, 4xxx income, 5xxx cost of sales, 6xxx costs, 7000 tax). System accounts may be renamed, never retired or moved.
**Sales post themselves.** In the same transaction as each payment, the day's `sales` entry is recomputed from the orders: Dr each method's account (payments taken that day, change netted off cash) · Cr 4000 sales ex VAT before discount · Dr 4080 discounts ex VAT · Cr 2140 VAT (Σ per-order vat, identical to reports) · balance to 2050 (payments on orders not yet closed). Ledger sales + VAT for a day = `/reports/summary` gross. A fault in the books never blocks a payment (savepoint, logged); closing a month first re-posts its days.
**Months close in order**, owner only, once ended and with no failing check. **No year-end entry**: the balance sheet and trial balance fold earlier years' profit into retained earnings using `yearEndMonth` (fixed once a month is closed).

**Endpoints** (all `/books`, [owner, manager, accountant] unless marked [owner] = owner or accountant; shapes in `web/src/lib/books.ts`)
- `GET /books` → `BooksInfo` · `POST /books/setup` [owner] `{from, yearEndMonth?, balances:[{code, amount}]}` — opening entry dated the day before `from`; `amount` positive in the account's own direction; difference goes to 3100. May be repeated until a month is closed (409 `month_closed`) or other entries predate `from` (409 `has_entries`). · `PATCH /books` [owner] `{yearEndMonth?, incomeTaxPercent?, payroll?:{paye,nssf,wcf,sdl}}`
- `PUT /books/accounts/:code {name, line?, active?}` — `line` required on create; not `NON_CURRENT_ASSETS`, `EQUITY_RETAINED`, `INVENTORY`, `TAX`, `DEPRECIATION`.
- `GET /books/entries?from&to&source&code&q&limit&offset` → `{entries, total}` · `POST /books/entries {id, date, memo, lines:[{code, amount, note?}]}` (manual) · `GET /books/entries/:id` · `GET /books/ledger/:code?from&to` → `AccountLedger`
- `GET /books/statements?from&to&compare=none|previous|year` → `{range, compare?, current: Statements, prior?: Statements}`
- `GET /books/money` → `MoneyView` · `POST /books/money {id, kind:"out"|"in"|"transfer", date, account, code, amount, memo, vat?, fee?, stock?}` — `account` = money account moved; `code` = other side (for transfer: destination money account). `vat` splits VAT out of `amount` (cost accounts, paid or refunded → 2145; income and 4090 → 2140; needs `vatRatePercent > 0`). `fee` (out, transfer) adds Dr 6300 / Cr `account`. `out`/`in` may not use system-owned codes 1100, 15xx, 2000, 2050, 2140, 2145, 4000, 4080, 6000, 602x, 6400, 7000, 5090, 4110 or a money account. · `POST /books/counts {id, account, date, counted, note?}` — difference vs the ledger at that date posts to 6195 (1010/1020) or 6300; returns `MoneyCount`.
- `GET /books/suppliers` → `SuppliersView` · `PUT /books/suppliers/:id {name, phone?, tin?, active?}` · `POST /books/bills {id, supplierId, number, date, dueDate?, amount, code, vat?, opening?, memo?, stock?}` — Dr code (cost, or 15x0 cost account) + Dr 2145 · Cr 2000; `opening: true` posts nothing (already in opening 2000). Duplicate number per supplier 409 `duplicate_bill`. · `POST /books/bills/:id/payments {id, date, account, amount}` — 409 `overpay`; not before the bill date. · `DELETE /books/bills/:id` (opening bills without payments).
- `stock: [{itemId, qty, amount}]` on money-out/bills also receives goods: `amount` = its share of the total as invoiced (VAT included when `vat`), Σ ≤ total.
- `GET /books/stock?asOf` → `StockView` · `PUT /books/stock/:id {name, unit, cost?, reorder?, productId?, perSale?, active?}` · `POST /books/stock/moves {id, itemId, date, kind:"receive"|"waste"|"use", qty, cost?, note?}` · `POST /books/stock/count {id, date, items:[{itemId, qty}], note?}` — items left out keep their book quantity (never zero); several counts a day are allowed, none before a later-dated one. A count settles everything up to its day: goods dated before the last count are refused (409 `counted`), reversing an earlier purchase leaves the goods, and linked sales up to it are frozen as daily `sold` moves. Valued at the average cost of its own day. `DELETE /books/stock/moves/:id` (hand-typed moves) · `DELETE /books/stock/count/:id` (latest count, only when it posted nothing). Periodic system: purchases are cost of sales (50xx); a count sets 1100 to Σ qty × average cost and posts the difference to 5090. An item linked to a product falls by `perSale` for each one sold. Average cost: weighted on receipt.
- `GET /books/people` → `PeopleView` · `PUT /books/people/:id Employee` · `PUT /books/absences/:id` · `DELETE /books/absences/:id` · `GET /books/payroll?month` → `PayrollView` · `POST /books/payroll {id, month, account, adjust?:[{employeeId, bonus?, advance?}]}` — pays everyone not yet paid for the month. Unpaid days (unpaid absence, or not employed) cut `round(salary × days / days in month)`. Gross = salary − cut + bonus; NSSF 10% + 10%; PAYE on gross − NSSF (bands in `payroll.ts`); WCF 0.5%; SDL 3.5% when ≥ 10 are employed. Dated min(month end, today). `advance` recovers 1220 (never more than it holds). If SDL starts applying after a part-run, 409 `sdl_changed`: reverse it and pay everyone together.
- `GET /books/assets?month` → `AssetsView` · `POST /books/assets {id, name, code, cost, residual, boughtOn, months, openingDepreciation?, account?}` (`account` null = already in the books; `DELETE /books/assets/:id` while nothing is posted) · `POST /books/assets/:id/dispose {id, date, proceeds, account?}` · `POST /books/depreciation {id, month}` — straight line, full month from the month bought; ⌈(cost − residual) / months⌉ capped at what is left.
- `GET /books/tax?month` → `TaxView` · `POST /books/vat {id, month}` (return: moves 2140/2145 balances at month end to 2147; a credit carries forward; month must have ended; a month with undeclared VAT cannot be closed; a later return takes in earlier undeclared months) · `POST /books/income-tax {id, date, amount}` (signed provision Dr 7000 Cr 2150). Paying TRA/NSSF/WCF = `POST /books/money` kind `out` to 2100/2110/2120/2130/2147/2150.
- `GET /books/close?month` → `CloseView` · `POST /books/close {month}` [owner] · `POST /books/reopen {month}` [owner] (latest closed month only; kept in the close log).

**Not built (deliberate):** multi-branch, recruitment/rota, budgets/forecast, PDF/XLSX files (print view + CSV instead), customer credit sales, recipe costing beyond one product ↔ one stock item. Statutory rates (checked Nov 2026) live in one place: `web/src/lib/payroll.ts`.

**Bank statement** (web `/bank`; `web/src/server/books/bank.ts`; shapes in `web/src/lib/bank.ts`). Ticks a bank (or mobile-money) statement off against the ledger lines of one money account.
- `GET /books/bank?account=<code>` → `BankView { account, accounts:[{code,name}] (money accounts), lines: BankLine[] (newest first, ≤ 1000), counts:{unmatched, matched, ignored}, statementBalance (Σ imported amounts), ledgerBalance (balanceOf account), unmatchedLedger: [{entryId, n, date, ref, memo, amount}] (lines on the account in the imported date range not ticked, ≤ 500) }` · `BankLine { id, date, description, amount (signed: + in, - out), ref?, status: "matched"|"unmatched"|"ignored", match?: {entryId, n, date, ref, memo} }`.
- `POST /books/bank/import {account, lines:[{date, description (≤200), amount (signed, ≠0), ref?}] (1..5000)}` → `{added, skipped, matched}`. CSV is parsed in the browser (column picker: date, description, amount or money-in/money-out, reference; date formats YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD Mon YYYY). `fingerprint = date|amount|description|nth` (nth = occurrence of that triple in the file) so re-importing the same or an overlapping statement skips lines already there. After import, auto-match: same account, same signed amount, ledger date within ±3 days, not already ticked; closest date wins, then the earliest line.
- `POST /books/bank/lines/:id {action:"match", entryId, n} | {action:"unmatch"} | {action:"ignore"} | {action:"restore"} | {action:"post", entryId (new UUID), code, memo, vat?}` — `post` records the line as money in/out through the same rules as `POST /books/money` (dated the bank date; refused in a closed month) and ticks it against the new entry. 409 `already_matched`, 422 when the amounts differ.
- Bank lines are a register beside the ledger: they never post anything except through `post`.

## 12. Home and HR attendance
**Home** (web `/home`, the landing page after sign-in; `web/src/server/home.ts`; shapes in `web/src/lib/home.ts`). `GET /home` [owner, manager, accountant] → `HomeView { today, till?: {gross, orders, open:{orders, value}, byMethod, lastWeekGross} (owner/manager only), month: {month, gross, profit? (books set up)}, attention: Attention[], clockedIn: [{employeeId, name, since}], clocks (someone active is linked to a till login) }` · `Attention { key, tone: "critical"|"warn"|"info", title, detail, href, amount? }`, worst first. Sources (each only when it applies): books not set up; months ended but not closed; VAT return not filed for an ended month; payroll not run for last month; bills overdue / due within 7 days; stock at or below reorder level; bank lines not ticked; orders still open from an earlier day (till roles only). Plain words, every item links to the page that fixes it. Reads only; no new tables.

**Attendance** (web `/attendance` and `/clock`; `web/src/server/attendance.ts`; shapes in `web/src/lib/attendance.ts`). An employee (§11 People) may be linked to one till login: `Employee.staffId?` (`PUT /books/people/:id` accepts `staffId: uuid|null`; must be an active staff member of the business, one employee per login, 409 `staff_linked`).
- `GET /attendance/me` [any staff] → `{linked, name?, open?: AttendanceRecord, today: AttendanceRecord[]}` · `POST /attendance/clock {id, action:"in"|"out"}` [any staff] — clocks the caller's linked employee. 409 `not_linked`, `already_in`, `not_in`. Idempotent on `id` for `in`. Returns `{open?: AttendanceRecord, record}`.
- `GET /attendance?from&to` (EAT days, ≤ 62 days, default this month) [owner, manager, accountant] → `AttendanceView { from, to, people: [{employeeId, name, job?, staffId?, hours (ms total), days (days with a record), open?: inAt}], records: AttendanceRecord[], absences: [{employeeId, fromDate, toDate, kind}] }` · `AttendanceRecord { id, employeeId, date, inAt, outAt?, note?, source: "clock"|"manual" }`.
- `PUT /attendance/:id {employeeId, inAt, outAt?, note?}` [owner, manager, accountant] adds or corrects a record (`inAt ≤ now`, `outAt > inAt`, a shift ≤ 24 h; one open record per person) · `DELETE /attendance/:id` [same].
- Attendance does not change pay by itself: a missed day becomes unpaid leave only when someone records it as an absence (§11), which payroll already cuts.
- `/clock` (web, any role): sign in with business code, username and PIN, clock in or out, signed out again automatically. Android: "Clock in / Clock out" in the app menu (online only).

## 13. Staff self-service and scheduling

The employee's individual login in People & pay is the sole link for My work. All personal queries resolve the authenticated business and login again on the server. Linking grants access to historical payslips, so verify the employee and never link a shared login. Deactivate a departed employee's login and unlink it. Employment dates determine scheduling eligibility. A leaving date alone does not revoke a login.

- On the web, floor staff signing in at /login reach /my-work. Back-office roles can open My work under HR. A linked employee can clock in or out through the existing attendance service, see today's and upcoming shifts, update phone and email, review their own current payroll status and saved payslips, and submit or track leave. Download creates a text copy. Print supports saving a PDF through the browser. Payment status reflects payroll posting only. Reversals withdraw the saved slip.
- Owners and managers schedule shifts and review requests at /schedule. Each shift belongs to one employee. Shifts may cross midnight, last up to 24 hours and use East Africa Time. A shift may meet another at its boundary. It cannot overlap another shift or an absence. Recorded attendance stays independent.
- Pending requests do not change pay. A different manager or owner must review the request. Resolve conflicting shifts first. Approval and the corresponding absence commit together, including the existing guard against changing unpaid days after payroll. Deleting that absence through People & pay cancels approval and preserves the request history. The requester and the currently linked employee cannot approve, decline or cancel their own leave. Accountants retain normal books and attendance access but cannot schedule shifts, decide requests or cancel approved leave.
- A staff PIN sign-in is fresh for 15 minutes for personal and sensitive management operations. Normal POS sessions retain their existing expiry. The shared web clock signs in with a single-purpose 90-second session. See [API details](web/docs/API.md#staff-self-service).
