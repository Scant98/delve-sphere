# DELVE POS

Modular point-of-sale for Tanzania. One server, thin clients, live everywhere.

| Part | Path | Stack |
|---|---|---|
| API + back-office web | `web/` | Next.js 16, SQLite (`node:sqlite`), SSE + signed webhooks |
| Local relay (orders reach the kitchen without internet) | `relay/` | one Node file, no packages |
| POS app (waiter / counter / kitchen) | `android/` | Kotlin, Jetpack Compose, Room, OkHttp — offline-first |
| Contract (read first) | `SPEC.md` | entities, endpoints, money/VAT, sync rules |

**Verticals** pick the modules: `restaurant` → waiter (tables, orders), counter (payments), kitchen board; `retail` → counter only. Add a vertical in `web/src/server/verticals.ts`.

**Realtime**: every change is written to an event log in the same DB transaction, streamed over SSE (`/api/v1/events`) to the web and Android apps, and delivered to your own systems as HMAC-signed webhooks (`web/docs/API.md`). Android keeps working offline and replays its outbox idempotently.

## Run it (dev)
```bash
cd web && npm install
cp .env.example .env.local        # admin and HTTP provisioning are optional
npm run seed                      # DEMO restaurant + DUKA retail (logins in SPEC §8)
npm run dev                       # http://localhost:3000  (login: DEMO / owner / 111111)

cd ../android && export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
./gradlew assembleDebug           # emulator reaches the host at http://10.0.2.2:3000
```
**Platform admin (DELVE staff)**: set `ADMIN_KEY` in `.env.local`, open `/admin` — every business with its status, paid-until date, staff online and last use. Add a business, record what it paid DELVE, shut it down or turn it on, reset a staff PIN. Unpaid businesses stop by themselves one day after the paid-until date. Sales are private to each business and never shown.

**Delve AI** (back office, every page; `web/src/server/assistant.ts`, `facts.ts`): ask about sales, stock, costs, staff, busy hours, voids or the next 7 days, in English or Swahili. Every figure is worked out on the server from the records; the forecast says how far off it has been. With `ANTHROPIC_API_KEY` set and switched on by the owner in Settings, Claude also answers general questions (without the business's records) and questions in between (it may look up the same figures, for the same person, through one read-only tool). A figure Claude writes that is in no record is not shown. 40 questions to Claude per business an hour.

**Themes**: Delve (default: white and deep green), Carbon, Deep Teal, Steel, Mist (light) or System. Android starts in Carbon — from the DELVE brand palette (`SPEC.md` §9), chosen per device in Settings on web and Android.

**Payment channels**: each business enables the modes it accepts (cash, M-Pesa, Tigo Pesa / Mixx by Yas, Airtel Money, HaloPesa, card) in Settings; every paid order shows its mode of payment in lists, detail, receipt and reports. Orders and reports export to CSV.

**Discounts and kitchen alerts**: a cashier or manager can give an order-level discount before payment (amount or percent preset; receipts show Subtotal / Discount / Total, reports total the discounts given); the kitchen board beeps when a new ticket arrives, with a per-device mute.

**Books and financial statements** (web back-office, owner/manager/accountant; `SPEC.md` §11): one double-entry ledger per business. Till sales post themselves in the same transaction as the payment, so statements are live and always agree with the till. Profit & loss, balance sheet, cash flow, changes in equity, trial balance and property & equipment, for a month, quarter, year or any dates, with comparatives, CSV and a printable A4 pack. Around it: money in/out/transfers and cash counts, suppliers and bills, stock with counts, people, absences and payroll (PAYE, NSSF, WCF, SDL), assets and depreciation, VAT returns and income tax, month-end checks and closing. To start: open **Accounts & set-up**, choose the first day and enter what the business owned and owed.

**Home** (`/home`, the landing page; `SPEC.md` §12): today's takings and open orders against the same day last week, this month's sales and provisional profit, who is clocked in, and a short "needs your attention" list across till and books (books not set up, months not closed, VAT not filed, payroll not run, bills due, stock low, bank lines not ticked, orders left open), each linking to the page that fixes it.

**Accountant login**: an owner can add staff with the `accountant` role. They use the web back-office only and see Home, orders, reports, the books and HR, with the owner's powers in the books (set-up, closing and reopening months), but cannot touch the till, menu, staff or settings.

**Staff self-service** (web): link an individual login under People & pay. Staff use /login to see My work, their own shifts, time clock, payment status, payslips, contact details and leave requests. Owners and managers use Shifts & leave to schedule and review requests. See [SPEC §13](SPEC.md#13-staff-self-service-and-scheduling) and the [production safeguards](deploy/vps/README.md#protecting-employee-records).

**Floor plan** (`/tables`): the restaurant from above, zone by zone, with live states and open bills. Choosing a table starts or opens its order in the web till (`/pos?table=…`, `?order=…`, `?pay=…`). Owners and managers place, turn, add and remove tables under **Edit layout**. English and Swahili, the same choice as the till.

**Web till** (`/pos`, `SPEC.md` §6): the Android app's waiter, counter and kitchen screens in a browser, installable on iPhone, iPad and computers, in English and Swahili, and working offline. Texts come from the Android app (`node web/scripts/pos-text.mjs`). `/get-app` and **Get the app** in the back office offer both; `deploy/vps/package.sh` adds the signed APK from `dist/` to each release.

**HR and attendance** (`SPEC.md` §12): link each person in People & pay to their till login; staff then clock in and out on the web `/clock` page or from the Android app menu. **Attendance** shows who is in, hours and days per person, and the days someone was not in, which a manager can record as leave (unpaid leave is cut by payroll).

**Bank statement** (`/bank`, `SPEC.md` §11): import a CSV statement for a bank or mobile-money account, map its columns once, and DELVE ticks each line off against the books (same amount within 3 days). Lines left over can be ticked by hand, recorded as money in/out, or ignored; re-importing an overlapping statement skips lines already there.

New customer: `npm run provision -- --name "Mgahawa X" --vertical restaurant --owner-name Asha --username asha --pin 123456 --sample` (or the `/provision` page).
A customer created in the DELVE admin gets a one-time key instead: the owner opens `/signup`, enters the key, chooses a PIN and fills in the business details.

## Deliveries
- Set up areas, fees and riders in Settings, Deliveries. The till then has a Deliveries tab for orders by phone or WhatsApp.
- A rider needs no login: on the till, "Rider's phone" makes a private link for them. It lists their orders and, after they allow it, shares their phone's GPS while the page is open. Phones stop sharing when the page is closed or the screen is locked; sharing in the background would need an Android app for riders.
- Google's map on the till needs `GOOGLE_MAPS_KEY` (see `web/.env.example`; on the VPS put it in `/etc/delve/platform.env` and restart `delve`). Google asks for a billing account. Without a key, places open in Google Maps by link.

## Hardware store
- Shop: `/hardware` (catalogue, cart, customer accounts, invoices, tracking). Staff: `/admin/store`, signed in with `ADMIN_KEY`.
- Everything lives in `store.db` in `DATA_DIR`, pictures included. It is filled from `web/src/lib/delve-hardware.json` on the first visit; after that, edit products in the admin.
- A product without a price shows "Price on request". The order then waits for staff to confirm it before the customer can pay.
- An order goes: waiting for payment, paid, being prepared, on the way (or ready to collect), delivered. Only confirmed money moves it past "waiting for payment".
- Bank, mobile money and cash are confirmed by staff. Online payment uses Pesapal and appears when its keys are set (see `web/.env.example`).
- Email goes through Resend once `RESEND_API_KEY`, `EMAIL_FROM` and `PUBLIC_SERVER_URL` are set: order updates and password links to customers, order alerts to the address in Settings. Messages wait in `store.db` and are retried for about 21 hours. Without the keys nothing is sent and the shop works as before.
- `web/src/server/store/supplier-costs.json` holds trade prices. It is private and git-ignored: never commit it. Without it the store starts with no supplier costs.

## Test
`cd web && npm test` (two shop tests need the private `supplier-costs.json`; API, roles incl. accountant, tenant isolation, SSE, webhooks, SSRF, Home, attendance, bank statement, and the books: ledger, statements, registers, month end) · `npm run test:start` (same against the production build) · `cd android && ./gradlew testDebugUnitTest lintDebug` (127 unit tests). Emulator evidence: `android/docs/evidence/`.

## Production notes
- [AWS VPS test deployment and recovery](deploy/vps/README.md) includes a standalone package, HTTPS proxy, systemd service and nightly SQLite backups.
- Run **one** Node process behind HTTPS. Bind Node to loopback and set TRUST_PROXY=1 only behind a proxy that overwrites client IP headers. Keep DATA_DIR persistent. Leave ADMIN_KEY and PROVISION_KEY unset unless needed. Use separate random keys when enabling either endpoint.
- Release Android builds are HTTPS-only and unsigned: set your server with `-PserverUrl=https://…` and add a signing config.
- Webhook secrets are stored in plaintext (needed to sign); protect the DB file.

## Website preview (Vercel)
https://delve-kappa.vercel.app shows the public marketing website only and deploys automatically on every push to `master` (other branches get their own preview URL, with the whole app and demo data: see below). Vercel project `delve`, Root Directory `web`, env `SITE_ONLY=1 DATA_DIR=/tmp/delve TRUST_PROXY=1`. `SITE_ONLY=1` switches the POS off there: every other page redirects to the home page, `/api` returns 404 and the "Log in" links are hidden. **Previews of other branches** ignore `SITE_ONLY` and show the whole app with the SPEC §8 demo businesses and six weeks of made-up sales, to look at work before it goes live. Their disk is temporary: what you enter can disappear at any time, so never use real data there. To demo the POS on the main address instead, remove `SITE_ONLY` and set `DEMO_SEED=1` (temporary database, reloaded with the SPEC §8 demo businesses on each cold start: never real customer data).

## Not in v1 — decide before selling to tax-registered customers
- **TRA fiscal receipts (EFD/VFD): not implemented.** Receipts are internal and say so. VAT-registered businesses in Tanzania need a TRA-compliant fiscal solution; the `order.upserted:paid` webhook is the integration point.
- Mobile-money/card payments are **recorded** (cashier types the transaction ref), not initiated or verified with M-Pesa/Tigo/Airtel/Halo APIs.
- No Bluetooth/ESC-POS printing (receipt is shared as text; printable page at `/receipt/<orderId>` on web), no hotel/industrial verticals, no multi-branch, no WorkManager background sync (sync runs while the app is open).
