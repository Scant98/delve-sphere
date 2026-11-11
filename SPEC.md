# DELVE POS — Contract (v1)

Single source of truth for **backend (Next.js)**, **web back-office (Next.js)** and **Android (Kotlin/Compose)**.
If code and this file disagree, fix the code — or change this file first and say so.

Layout: `web/` (Next.js: API + back-office) · `android/` (Kotlin app) · `delve_sphere_app/` (legacy Flutter prototype, untouched).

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
- `lineTotal = unitPrice * qty` (non-voided items only). `total = Σ lineTotal`.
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
Staff      { id, name, username, role: "owner"|"manager"|"cashier"|"waiter"|"kitchen", active }   // pin never returned
Category   { id, name, sort }
Product    { id, categoryId, name, price, available, needsPrep }   // needsPrep=false (drinks, packaged) skips kitchen
Table      { id, name, seats, zone? , active }                      // only for verticals that have "waiter"
Order      { id, number, type: "dine_in"|"takeaway"|"counter", tableId?, staffId, customerName?, note?,
             status: "open"|"billing"|"paid"|"void", items: OrderItem[], payments: Payment[],
             total, vat, paid, createdAt, updatedAt, closedAt?, receiptNo?, voidReason? }
OrderItem  { id, productId, name, unitPrice, qty, note?, status: "draft"|"new"|"preparing"|"ready"|"served", voided, sentAt? }
Payment    { id, method, amount, reference?, staffId, createdAt }
```
- `number`: per-business sequence assigned by the server on creation. `receiptNo`: per-business sequence assigned when the order becomes `paid` (format shown to users: `R-000123`; stored as int).
- `name`/`unitPrice` on OrderItem are snapshots taken by the server at add-time.
- Multiple open orders per table are allowed (separate checks). Table state is derived by clients: *free* (no open/billing order), *occupied* (open), *billing* (any billing).
- Verticals (`web/src/server/verticals.ts`): `restaurant` → modules `["waiter","counter","kitchen"]`, tables enabled · `retail` → `["counter"]`, no tables, order type `counter` only.
- Role → visible modules: waiter→`waiter`; cashier→`counter`; kitchen→`kitchen`; manager/owner→all of the business's modules. Back-office (web) is for owner/manager only.

## 5. Endpoints (role in brackets; owner ⊃ manager ⊃ cashier/waiter/kitchen for admin things only)
**Auth / identity**
- `POST /auth/login {businessCode, username, pin}` → `{token, staff, business}` (+ sets cookie). PIN = 4–8 digits, stored with scrypt/bcrypt-class hash. Rate limit: 5 failures / 15 min per (businessCode+username) and per IP → 429. Same error for unknown business/user/bad PIN.
- `POST /auth/logout` · `GET /me` → `{staff, business}`
- `POST /businesses` (header `x-provision-key` must equal env `PROVISION_KEY`; constant-time compare) `{name, vertical, owner:{name, username, pin}, sampleData?: bool}` → `{business, token}`; generates a 6-char uppercase business `code` (no 0/O/1/I). `sampleData` seeds a sample menu (+ tables for restaurant).
**Sync** [any staff]
- `GET /snapshot` → `{seq, serverTime, business, staff, categories, products, tables, orders}` — `orders` = all `open`/`billing` orders + `paid`/`void` orders closed since 00:00 EAT today. `seq` is read in the **same DB transaction** as the data. Staff list only for owner/manager; others get just themselves.
- `GET /events?since=N` → **SSE** (`text/event-stream`): each message `id: <seq>`, `event: change`, `data: <ChangeEvent JSON>`; `retry: 3000`; comment heartbeat `: ping` every 15 s; honors `Last-Event-ID`. If `Accept: application/json` or `?format=json` → `{events:[…], seq}` (max 500 per call). If `since` is older than retention (7 days) → `410 {error:"gone"}` ⇒ client re-snapshots. Only the caller's business events.
  `ChangeEvent { seq, type: "<entity>.upserted"|"<entity>.deleted", entity: "order"|"product"|"category"|"table"|"staff"|"business", id, action?, data|null, at }`
  `action` (orders only): `created|items_added|item_updated|sent|item_status|billing|payment|paid|voided`.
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
- `POST /orders/:id/payments {id, method, amount, reference?}` [cashier, manager, owner]. Auto-sends remaining drafts. When `paid ≥ total` and `total > 0`: status `paid`, `closedAt`, `receiptNo` assigned, action `paid`. 409 `order_closed`, `overpay`, `empty_order`.
- `POST /orders/:id/void {reason?}` [manager, owner]; 409 `has_payments` if any payment exists.
- `GET /orders/:id` · `GET /orders?status=&from=&to=&method=&limit=` (`method` = orders having a payment by that method; history, newest first, limit ≤ 200) [any staff; waiters see only their own].
- `GET /orders/:id/receipt` → `{business:{name,tin?,vrn?,address?,phone?,receiptFooter?}, receiptNo, number, issuedAt, tableName?, staffName, lines:[{name,qty,unitPrice,lineTotal}], total, vat, net, vatRatePercent, payments, change}` (only `paid` orders; else 409 `not_paid`).
**Reports** [manager+]: `GET /reports/summary?from=&to=` (EAT-day bounds, max 93 days) → `{orders, gross, vat, net, byMethod:{method:amount}, byDay:[{date:"YYYY-MM-DD", orders, gross}], topProducts:[{productId,name,qty,amount}] (top 10), byStaff:[{staffId,name,orders,gross}]}` — counts `paid` orders only.
**Webhooks (outbound)** [owner/manager]
- `GET /webhooks` · `POST /webhooks {url, events?: string[] (default ["*"])}` → `{id, url, events, active, secret}` (**secret shown once**, 32 random bytes hex) · `DELETE /webhooks/:id` · `GET /webhooks/:id/deliveries` (last 50).
- `events` entries match `type` (`order.upserted`), `type:action` (`order.upserted:paid`) or `*`.
- Delivery: `POST <url>` body = `{id:"evt_<seq>", seq, type, action, businessId, at, data}`, headers `X-Delve-Event`, `X-Delve-Timestamp` (ms), `X-Delve-Signature: sha256=<hex HMAC-SHA256(secret, "<timestamp>.<rawBody>")>`, `User-Agent: DELVE-POS/1`. 2xx = delivered; otherwise retry with backoff 5s, 30s, 2m, 10m, 1h, 6h then `failed`. Persisted (survives restart), 5 s timeout, no redirects followed.
- **SSRF guard**: https only (http allowed only when `NODE_ENV!=production` or `ALLOW_INSECURE_WEBHOOKS=1`); resolve host and reject loopback/private/link-local/metadata ranges (unless `ALLOW_PRIVATE_WEBHOOKS=1` for dev).
**Platform admin** (DELVE staff, not tenants; all under `/admin`, cookie `delve_admin` — httpOnly, SameSite=Strict, 12 h, random 32-byte token stored hashed in `admin_sessions`; same-origin check on writes)
- Enabled only when env `ADMIN_KEY` is set (else 403). `POST /admin/login {key}` (constant-time compare; 20 failures / 15 min → 429) · `POST /admin/logout`.
- `GET /admin/overview` → `{serverTime, totals:{businesses, suspended, staff, online, openOrders, ordersToday, grossToday}, businesses:[{id, code, name, vertical, suspended, createdAt, staff, online, openOrders, ordersToday, grossToday, gross30d, lastActivityAt?}]}` (today = EAT day; orders/gross count `paid` orders by `closedAt`; `lastActivityAt` = newest event).
- `GET /admin/businesses/:id` → `{business (overview row + tin?, phone?, address?, vatRatePercent, paymentMethods), staff:[{id, name, username, role, active, lastSeenAt?, online}], byDay:[{date, orders, gross}] (last 14 EAT days), byMethod:{method:amount} (last 30 days, change netted off cash), recentOrders:[{id, number, status, total, staffName, createdAt, methods: PaymentMethod[]}] (last 20)}`.
- `POST /admin/businesses` = same body/result as `POST /businesses` without the provision key · `PATCH /admin/businesses/:id {suspended: boolean}` · `POST /admin/businesses/:id/staff/:staffId/pin {pin}` (support reset; revokes that staff's sessions).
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

Text pairs must clear WCAG AA (4.5:1). Receipts stay black-on-white in every theme. POS screens must work one-handed on a phone and on a 7–10" tablet. Android strings in `values/` (en) and `values-sw/` (sw) — all user-visible text; web back-office and admin console English only in v1.

## 10. Explicitly out of scope for v1 (do not build; mention in README)
TRA fiscal integration (EFD/VFD — internal receipts only, **not** tax-authority receipts), direct mobile-money/card API integration, Bluetooth ESC/POS printing (receipt share-as-text on Android + printable web page instead), inventory/stock, hotel & industrial verticals, split-item bill splitting, multi-branch.
