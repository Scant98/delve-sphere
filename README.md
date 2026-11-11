# DELVE POS

Modular point-of-sale for Tanzania. One server, thin clients, live everywhere.

| Part | Path | Stack |
|---|---|---|
| API + back-office web | `web/` | Next.js 16, SQLite (`node:sqlite`), SSE + signed webhooks |
| POS app (waiter / counter / kitchen) | `android/` | Kotlin, Jetpack Compose, Room, OkHttp — offline-first |
| Contract (read first) | `SPEC.md` | entities, endpoints, money/VAT, sync rules |
| Legacy prototype | `delve_sphere_app/` | Flutter, mock data — superseded, safe to delete |

**Verticals** pick the modules: `restaurant` → waiter (tables, orders), counter (payments), kitchen board; `retail` → counter only. Add a vertical in `web/src/server/verticals.ts`.

**Realtime**: every change is written to an event log in the same DB transaction, streamed over SSE (`/api/v1/events`) to the web and Android apps, and delivered to your own systems as HMAC-signed webhooks (`web/docs/API.md`). Android keeps working offline and replays its outbox idempotently.

## Run it (dev)
```bash
cd web && npm install
cp .env.example .env.local        # set PROVISION_KEY
npm run seed                      # DEMO restaurant + DUKA retail (logins in SPEC §8)
npm run dev                       # http://localhost:3000  (login: DEMO / owner / 111111)

cd ../android && export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
./gradlew assembleDebug           # emulator reaches the host at http://10.0.2.2:3000
```
**Platform admin (DELVE staff)**: set `ADMIN_KEY` in `.env.local`, open `/admin` — every business with staff online, open orders, today's and 30-day takings, last activity; drill into staff, sales and payment modes; suspend/reactivate a business, reset a staff PIN, create a business.

**Themes**: Carbon (default), Deep Teal, Steel, Mist (light) or System — from the DELVE brand palette (`SPEC.md` §9), chosen per device in Settings on web and Android.

**Payment channels**: each business enables the modes it accepts (cash, M-Pesa, Tigo Pesa / Mixx by Yas, Airtel Money, HaloPesa, card) in Settings; every paid order shows its mode of payment in lists, detail, receipt and reports. Orders and reports export to CSV.

New customer: `npm run provision -- --name "Mgahawa X" --vertical restaurant --owner-name Asha --username asha --pin 123456 --sample` (or the `/provision` page).

## Test
`cd web && npm test` (56: API, roles, tenant isolation, SSE, webhooks, SSRF) · `npm run test:start` (same against the production build) · `cd android && ./gradlew testDebugUnitTest lintDebug` (97 unit tests). Emulator evidence: `android/docs/evidence/`.

## Production notes
- Run **one** Node process (`npm run build && npm start`) behind HTTPS (Caddy/nginx), set `TRUST_PROXY=1`, a strong `PROVISION_KEY`, persistent `DATA_DIR`, and back up the SQLite file (e.g. nightly `sqlite3 .backup`). Scaling out needs Postgres — not built.
- Release Android builds are HTTPS-only and unsigned: set your server with `-PserverUrl=https://…` and add a signing config.
- Webhook secrets are stored in plaintext (needed to sign); protect the DB file.

## Not in v1 — decide before selling to tax-registered customers
- **TRA fiscal receipts (EFD/VFD): not implemented.** Receipts are internal and say so. VAT-registered businesses in Tanzania need a TRA-compliant fiscal solution; the `order.upserted:paid` webhook is the integration point.
- Mobile-money/card payments are **recorded** (cashier types the transaction ref), not initiated or verified with M-Pesa/Tigo/Airtel/Halo APIs.
- No Bluetooth/ESC-POS printing (receipt is shared as text; printable page at `/receipt/<orderId>` on web), no inventory, no hotel/industrial verticals, no multi-branch, no WorkManager background sync (sync runs while the app is open).
