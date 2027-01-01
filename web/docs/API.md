# DELVE POS API (v1)

Contract: `/SPEC.md` (binding). This file is the practical guide: how to run it, call it, and what the server decided where the spec was silent.

## Run

```bash
cd web
cp .env.example .env.local        # set PROVISION_KEY (long random value in production)
npm run seed                      # dev only: DEMO (restaurant) + DUKA (retail), logins in SPEC §8
npm run dev                       # or: npm run build && npm start
npm test                          # money vectors + full integration suite against the real server (next dev)
npm run test:start                # same suite against a production build (`next start`)
npm run provision -- --name "Mama Lishe" --vertical restaurant --owner-name Asha --username asha --pin 123456 --sample
```

Requires **Node >= 24** (built-in `node:sqlite`, native TypeScript stripping for scripts/tests). Data lives in `DATA_DIR` (default `./data`): `delve.db` + WAL files. **Back this directory up.** Single Node process only.

## Conventions

JSON, camelCase, epoch-ms times, integer TZS. Errors: `{ "error": "<code>", "message": "..." }`.

| Status | Codes |
|---|---|
| 400 `invalid` | malformed JSON / schema violation (zod) |
| 401 `unauthorized` | no/expired token, bad login |
| 403 `forbidden` | role not allowed, bad provision key |
| 404 `not_found` | unknown id **or an id that belongs to another business** |
| 409 | `order_closed` `overpay` `empty_order` `nothing_to_send` `product_unavailable` `invalid_transition` `has_payments` `not_paid` `id_conflict` `username_taken` `last_owner` `self_delete` |
| 410 `gone` | event cursor outside retention (or ahead of the server) -> re-fetch `/snapshot` |
| 413 | body > 256 KB |
| 422 `invalid` | well-formed but not allowed (retail `dine_in`, unknown table/product, discount above the subtotal, SSRF-rejected webhook URL, report range > 93 days) |
| 429 `rate_limited` | many login guesses at once for one username (has `Retry-After`, seconds), too many SSE streams |

Success statuses: creating calls (`POST /orders`, `/orders/:id/items`, `/orders/:id/payments`, catalog `PUT`) return **201 when something was created, 200 on an idempotent replay** (same body, no side effects). Everything else is 200. List endpoints (`GET /orders`, `GET /webhooks`, `.../deliveries`) return bare JSON arrays. `DELETE`s return `{"ok":true}`.

**Idempotency**: clients generate UUIDs for orders, order items and payments. Re-sending an id that already exists *in the same business/order* returns the current resource (200) even if the order was meanwhile paid, so an offline outbox can safely replay. The same id used elsewhere (other order or other business) is `409 id_conflict`. Sending an item/payment status equal to the current one is a no-op 200 as well.

**Auth**: `Authorization: Bearer <token>` or the `delve_session` cookie (HttpOnly, SameSite=Lax, `Secure` in production unless `COOKIE_SECURE=0`). Cookie-authenticated writes with a foreign `Origin` are rejected. Tokens are 30 days, stored hashed.

## Main flow (curl)

```bash
B=http://localhost:3000/api/v1
uuid() { cat /proc/sys/kernel/random/uuid; }

# 0. (once) provision a business — or `npm run seed`
curl -s $B/businesses -H "x-provision-key: $PROVISION_KEY" -H 'content-type: application/json' \
  -d '{"name":"Mama Lishe","vertical":"restaurant","owner":{"name":"Asha","username":"asha","pin":"123456"},"sampleData":true}'
#   -> {"business":{"code":"K7M2QX",...},"token":"..."}

# 1. login (PIN 4-8 digits; no lockout, after 5 wrong PINs each wrong answer takes 2 s)
TOKEN=$(curl -s $B/auth/login -H 'content-type: application/json' \
  -d '{"businessCode":"DEMO","username":"waiter1","pin":"444444"}' | jq -r .token)
AUTH="authorization: Bearer $TOKEN"

# 2. everything the app needs, plus the cursor for the change stream
curl -s $B/snapshot -H "$AUTH" | jq '{seq, products: (.products|length), tables: (.tables|length)}'

# 3. open a dine-in order with two items (client-generated ids)
ORDER=$(uuid); TABLE=$(curl -s $B/snapshot -H "$AUTH" | jq -r '.tables[0].id'); PROD=$(curl -s $B/snapshot -H "$AUTH" | jq -r '.products[] | select(.name=="Pilau").id')
curl -s $B/orders -H "$AUTH" -H 'content-type: application/json' \
  -d "{\"id\":\"$ORDER\",\"type\":\"dine_in\",\"tableId\":\"$TABLE\",\"items\":[{\"id\":\"$(uuid)\",\"productId\":\"$PROD\",\"qty\":2}]}"

# 4. send to kitchen, bill
curl -s -XPOST $B/orders/$ORDER/send -H "$AUTH"
curl -s -XPOST $B/orders/$ORDER/bill -H "$AUTH"

# 5. cashier takes a split payment (cash + M-Pesa); the last one closes the order and assigns receiptNo
CASH=$(curl -s $B/auth/login -H 'content-type: application/json' -d '{"businessCode":"DEMO","username":"cashier","pin":"333333"}' | jq -r .token)
#    optional order-level discount first (cashier/manager/owner; before any payment): total = subtotal - amount, VAT on the new total
curl -s $B/orders/$ORDER/discount -H "authorization: Bearer $CASH" -H 'content-type: application/json' \
  -d '{"amount":2000,"reason":"Mteja wa kawaida"}'      # amount 0 clears it; 422 if amount > subtotal, 409 has_payments after a payment
curl -s $B/orders/$ORDER/payments -H "authorization: Bearer $CASH" -H 'content-type: application/json' \
  -d "{\"id\":\"$(uuid)\",\"method\":\"cash\",\"amount\":5000}"
curl -s $B/orders/$ORDER/payments -H "authorization: Bearer $CASH" -H 'content-type: application/json' \
  -d "{\"id\":\"$(uuid)\",\"method\":\"mpesa\",\"amount\":7000,\"reference\":\"QGH7K2\"}"   # -> status "paid"

# 6. receipt JSON, daily report (manager/owner)
curl -s $B/orders/$ORDER/receipt -H "$AUTH" | jq
MGR=$(curl -s $B/auth/login -H 'content-type: application/json' -d '{"businessCode":"DEMO","username":"manager","pin":"222222"}' | jq -r .token)
curl -s "$B/reports/summary?from=2026-11-01&to=2026-11-07" -H "authorization: Bearer $MGR" | jq

# 7. live changes (SSE). Resume with Last-Event-ID (EventSource does this itself); JSON catch-up:
SEQ=$(curl -s $B/snapshot -H "$AUTH" | jq .seq)
curl -N "$B/events?since=$SEQ" -H "$AUTH"
curl -s "$B/events?since=$SEQ&format=json" -H "$AUTH"      # {"events":[...],"seq":N}  (max 500 per call; 410 => re-snapshot)
```

## Realtime notes

- `GET /events` emits `id: <seq>` / `event: change` / `data: <ChangeEvent>`, `retry: 3000`, and a `: ping` comment every 15 s. The cursor is `Last-Event-ID` if present, else `?since=`, else "from now". A stream is closed server-side when its session is logged out/deactivated (checked each heartbeat). Max 20 concurrent streams per user.
- Events are appended in the same SQLite transaction as the mutation; streams are woken after commit and always *read from the table*, so a missed wake-up can never lose an event. Writes made by another process (CLI) reach streams within ~2 s.
- Staff records are only streamed to owner/manager (and to the staff member concerned), mirroring `/snapshot`.
- `POST /auth/login` and `GET /snapshot` also answer `team: [{name, username, role}]`: the active waiters, cashiers and kitchen staff, so a shared device can show a box per person on its sign-in page. Additive: clients that do not know it can ignore it. Changes to it are not streamed; it comes with the next snapshot.
- `GET /orders/:id/receipt` also returns `type`, `customerName?` and, per line, `note?`.
- Snapshot `seq` is read in the same read transaction as the data: `snapshot + events(since: seq)` always reproduces the live state.

## Webhooks

```bash
curl -s $B/webhooks -H "authorization: Bearer $MGR" -H 'content-type: application/json' \
  -d '{"url":"https://example.com/delve","events":["order.upserted:paid"]}'
# -> {"id":"...","url":"...","events":[...],"active":true,"secret":"<64 hex, shown ONCE>"}
curl -s $B/webhooks/<id>/deliveries -H "authorization: Bearer $MGR"   # last 50: status pending|delivered|failed, attempts, lastStatus, lastError
```

`events` entries: `*`, `<entity>.<upserted|deleted>` or `<type>:<action>` (e.g. `order.upserted:paid`). Delivery is **at-least-once**: deduplicate on `id` (`evt_<seq>`), order by `seq`. Requests: `POST`, JSON body `{id, seq, type, action, businessId, at, data}`, headers `X-Delve-Event`, `X-Delve-Timestamp` (ms), `X-Delve-Signature: sha256=<hex>`, `X-Delve-Delivery`, `User-Agent: DELVE-POS/1`. Any 2xx = delivered; otherwise retried after 5 s, 30 s, 2 m, 10 m, 1 h, 6 h, then `failed`. 5 s timeout, redirects are not followed (a 3xx counts as a failure). Retries resend the identical body. Pending deliveries are stored in SQLite and resume after a restart.

Signature = `HMAC-SHA256(secret, "<timestamp>.<raw request body>")`, hex. Verify against the **raw bytes**, compare in constant time, and reject old timestamps (replay protection).

Node:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

export function verifyDelve(secret, rawBody /* Buffer|string */, headers, toleranceMs = 5 * 60_000) {
  const ts = headers["x-delve-timestamp"], sig = headers["x-delve-signature"] ?? "";
  if (!ts || Math.abs(Date.now() - Number(ts)) > toleranceMs) return false;
  const want = "sha256=" + createHmac("sha256", secret).update(`${ts}.`).update(rawBody).digest("hex");
  return sig.length === want.length && timingSafeEqual(Buffer.from(sig), Buffer.from(want));
}
```

Python:

```python
import hashlib, hmac, time

def verify_delve(secret: str, raw_body: bytes, headers: dict, tolerance_s: int = 300) -> bool:
    ts = headers.get("X-Delve-Timestamp", "")
    sig = headers.get("X-Delve-Signature", "")
    if not ts.isdigit() or abs(time.time() * 1000 - int(ts)) > tolerance_s * 1000:
        return False
    want = "sha256=" + hmac.new(secret.encode(), ts.encode() + b"." + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, want)
```

**SSRF guard**: URLs must be `https` (plain `http` only when `NODE_ENV != production` or `ALLOW_INSECURE_WEBHOOKS=1`), without credentials. The host is resolved and rejected if *any* address is loopback, private, link-local (incl. `169.254.169.254`), CGNAT, multicast, reserved, or an IPv6 equivalent/mapped form. The same check runs again at delivery time on the address actually connected to (DNS-rebinding safe). `ALLOW_PRIVATE_WEBHOOKS=1` disables it for LAN/dev receivers.

## Decisions where the spec was silent

- **Roles**: send/bill/add-items/create-order: waiter, cashier, manager, owner. Payments: cashier, manager, owner. Item status `served`: waiter, cashier, manager, owner; `preparing`/`ready`: kitchen, manager, owner.
- **Reports**: `byMethod` is net of change (change is always handed back in cash), so `sum(byMethod) == gross`. `from`/`to` accept `YYYY-MM-DD` (EAT day, `to` inclusive) or epoch ms; default today.
- **Payment channels**: `business.paymentMethods` lists the enabled methods (default all six, always in the order `cash, mpesa, tigopesa, airtelmoney, halopesa, card`, then the ones the business added; never empty). `PATCH /business {paymentMethods:[…]}` (unique known ids, owner/manager) changes which are on and emits `business.upserted`. A business can rename methods and add its own: `payment.method` is then a uuid, and `business.payMethods` (`{id, name?, needsRef, on, removed?}`) has its name, also after it was removed. `PUT /business/payment-methods/:id {name?, needsRef?, on?}` changes or adds one, `DELETE` removes an added one; `PUT` with `name` and `on: true` brings it back. Clients that send OkHttp's default `User-Agent` (`okhttp/…`) are taken for an old DELVE app and get `card` in place of an added method: set your own. A payment with a disabled method is `409 method_disabled`; replaying an already-recorded payment id still returns 200, and existing payments keep their method.
- **Order history** `GET /orders?from=&to=` filters on `createdAt`; `status` may be comma separated; `method=<id>` keeps only orders that have a payment by that method (unknown id → 422). `GET /orders/:id` is business-scoped (not waiter-scoped), because the snapshot already exposes every open order to every role.
- **Staff**: `DELETE /staff/:id` deactivates and emits `staff.upserted` with `active:false` (so clients can show/reactivate it). Managers can only manage cashier/waiter/kitchen accounts; only owners create/edit owners and managers; nobody can demote/deactivate themselves or the last owner. Changing a PIN or deactivating revokes that user's sessions.
- **Catalog `DELETE`** archives; archiving a category archives its products. `PUT` on an archived id un-archives it. Product/table `PUT` is full replacement (omitted booleans reset to their defaults).
- **Items**: editing/voiding items that would push `total` below what is already paid is `409 has_payments`. Voided drafts stay `draft`.
- **Corrected bills**: the owner can correct the payments of a `paid` order, or cancel it, in the back office. You get a normal `order.upserted` with action `payment` or `voided`, so a `paid` order can later change its `payments` or become `void`. Always replace your copy with `data`.
- **Discounts** (`POST /orders/:id/discount {amount, reason?}`): one amount per order, stored as given and clamped to the current `subtotal` whenever items change (voiding items below the discount shrinks it; its reason is dropped when it reaches 0). Re-sending the same amount+reason is a no-op 200. Orders and receipts carry `subtotal`, `discount`, `discountReason?`; `total`, VAT, `overpay`/`paid` checks and reports use the discounted total, and `reports/summary.discounts` is Σ `discount` over the paid orders in range.
- **VAT** is computed on read from `total` and the business rate; a paid order freezes its rate at payment time, so later rate changes never alter a receipt.
- `tableId` on a non-`dine_in` order is ignored (not an error) so an offline client can never lose an order over it.
- Staff sign-in never locks anybody out: after 5 wrong PINs for one username a wrong answer takes 2 seconds, and only two are checked at a time. The client's address is used only with `TRUST_PROXY=1` (`X-Real-IP` or the last `X-Forwarded-For`, set by your reverse proxy).

## Books

Contract: SPEC §11; shapes: `src/lib/books.ts`. Owner/manager only (`setup`, settings, `close`, `reopen`: owner). Nothing here is ever sent to `/events` or webhooks.

```bash
# start the books (once); repeatable until a month is closed
curl -X POST $B/books/setup -H "Authorization: Bearer $T" -H 'content-type: application/json' \
  -d '{"from":"2026-11-01","balances":[{"code":"1000","amount":5000000},{"code":"2000","amount":450000}]}'
# pay rent from the bank
curl -X POST $B/books/money ... -d '{"id":"<uuid>","kind":"out","date":"2026-11-10","account":"1000","code":"6100","amount":600000,"memo":"Shop rent"}'
# every statement for a month, beside the month before
curl "$B/books/statements?from=2026-11-01&to=2026-11-30&compare=previous" -H "Authorization: Bearer $T"
```

| 409 code | Meaning |
|---|---|
| `books_not_set_up` | call `POST /books/setup` first |
| `month_closed` `not_latest` `already_closed` `checks_failed` | month-end rules |
| `has_entries` | set-up would move the start past existing entries |
| `not_reversible` | sales, opening, reversals, or something still stands on it |
| `duplicate_bill` `overpay` `product_linked` `has_stock` `not_enough` `counted` | suppliers and stock (`counted`: a stock count has already settled that day) |
| `nothing_due` `earlier_month_due` `sdl_changed` `already_paid` `already_declared` `already_disposed` `depreciation_after` | payroll, assets, tax |
| `system_account` `account_in_use` | chart of accounts |

Statutory rates are in one file, `src/lib/payroll.ts`: check them each July. Back up before the first deploy of this version: migration v4 only adds tables and columns and runs by itself at start.

## Platform admin

For DELVE staff, not tenants: the console at `/admin` and the API under `/api/v1/admin`. Disabled (403) unless env `ADMIN_KEY` is set.

Auth is separate from tenant auth: `POST /admin/login {key}` sets the cookie `delve_admin` (httpOnly, `SameSite=Strict`, 12 h; the token is stored hashed in `admin_sessions`). There is no bearer form; tenant tokens are never accepted here and the admin cookie is never accepted by tenant routes. Writes must be same-origin. 20 failed logins in 15 minutes lock login for everyone until the window passes (`429`, `Retry-After`); signed-in sessions keep working.

| Endpoint | Result |
|---|---|
| `POST /admin/login {key}` · `POST /admin/logout` | `{ok:true}` + cookie |
| `GET /admin/overview` | `{serverTime, unavailable, totals:{businesses, suspended, staff, online}, businesses:[{id, code, name, vertical, mode, status, suspended, blocked, expiresAt, graceUntil, createdAt, staff, online, lastActivityAt?}]}` sorted by name |
| `GET /admin/businesses/:id` | `{serverTime, activationPending, business, staff:[{id, name, username, role, active, lastSeenAt?, online}], payments:[{id, at, amount, paidUntil, note}]}` |
| `POST /admin/businesses` | same body and result as `POST /businesses`, no provision key |
| `PATCH /admin/businesses/:id {suspended?, expiresAt?, mode?}` | the overview row |
| `POST /admin/businesses/:id/payments {id, amount, paidUntil, note?, resume?}` | records what the business paid DELVE and moves `expiresAt`; the overview row. Same `id` again is recorded once. `resume` also lifts a manual suspension |
| `DELETE /admin/businesses/:id/payments/:payment` | takes a mistyped payment off the list; `expiresAt` stays |
| `GET /admin/session` | `{ok:true}` while signed in |
| `POST /admin/businesses/:id/staff/:staffId/pin {pin}` | `{ok:true}`; revokes that user's sessions and clears their login lockout |

- `staff` counts active accounts. `online` = active staff seen in the last 2 minutes (`lastSeenAt` is written at most once a minute, on authenticated requests and SSE heartbeats). A login alone does not count as seen.
- **Sales are private to the business.** No admin endpoint returns orders, totals, takings or order activity. `lastActivityAt` is only when staff last used the system.
- `status`: `active`, `grace` (paid time over, still working for 24 h), `expired` (stopped by itself), `suspended` (stopped by DELVE). `expired` and `suspended` are blocked the same way.
- **Suspending** keeps all data and sessions. Login answers `403 suspended` only after correct credentials (a wrong PIN still gets `401`), every tenant route answers `403 suspended`, open event streams end at their next heartbeat (≤ 15 s). Reactivating restores existing sessions.

## Hardware store
Customers sign in with the `delve_customer` cookie, staff with the admin cookie. Money is whole TZS.

| Route | Use |
|---|---|
| `POST /store/account`, `POST/DELETE /store/account/session` | create an account, sign in, sign out |
| `POST /store/cart` | current prices and stock for a cart |
| `POST /store/orders` | place an order; send `expectedTotal`, `409 price_changed` if it differs |
| `GET/DELETE /store/orders/{invoice}` | read or cancel (before any payment) |
| `POST /store/orders/{invoice}/payments` | "I have paid": waits for staff to confirm |
| `PUT /store/orders/{invoice}/payments` | start online payment, returns `{url}` |
| `POST /store/track` | `{invoice, phone}`: status only, no names, address or amounts |
| `POST /store/account/reset` | `{login}`: email a one-hour password link; same answer whether or not the account exists |
| `POST /admin/store/email` | `{to}`: send a test email and report the result |
| `GET /store/pesapal` | Pesapal notification; the result is always checked with Pesapal |
| `/admin/store/...` | products, pictures (raw image body), pricing, banners, orders, payments, customers, settings |

## Staff self-service

All paths below use /api/v1. Use the existing authenticated cookie or bearer token. The server derives the employee from the current login and business. Personal mutations reject unexpected fields. An unlinked login gets linked=false on GET and 409 not_linked on writes. No employee payroll, contact or leave details are added to POS snapshots, events or webhooks.

| Method and path | Access | Request and result |
|---|---|---|
| GET /my-work | Individual login | Personal attendance, shifts, requests, contact details, this month's status (paid, pending or nothing_due) and recorded payslips. Includes remainingMs for the fresh sign-in window. |
| PATCH /my-work | Linked employee | phone and/or email. Send null or an empty string to clear one. |
| POST /my-work/leave | Linked employee | fromDate, toDate, kind and optional note. Returns 201 with id and pending status. Dates are inclusive, within employment and at most 366 days. |
| GET /schedule | Owner or manager | Employee names and link indicators, today's and future shifts and leave decisions, pending first. |
| PUT /schedule/shifts/:id | Owner or manager | Client UUID, employeeId, startsAt and endsAt in epoch milliseconds and optional note. Returns 201 on creation or 200 on edit. |
| DELETE /schedule/shifts/:id | Owner or manager | Removes the assignment without changing attendance. |
| POST /schedule/leave/:id | Owner or manager | status approved with boolean paid, or status declined. Optional reply. Unpaid leave requires paid=false. Repeated decisions return 409. |

A 403 reauth_required means the caller must sign in again with the normal PIN flow. The 15-minute check covers these routes, People & pay reads and writes, absence changes, payroll posting and reversal, and account maintenance under /staff/:id. No automatic replay of edits after signing in. Other POS operations retain their usual session duration. POST /auth/login also accepts optional clockOnly=true for the shared web clock. That short-lived session permits only GET /attendance/me, POST /attendance/clock and sign-out. Normal app clients should omit clockOnly.
