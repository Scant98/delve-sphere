# DELVE POS - Android (Kotlin / Compose)

Offline-first POS client for the DELVE server (`../web`, contract in `../SPEC.md`). Package `com.delve.pos`, minSdk 26, compile/target 36.
Stack: Kotlin 2.3, Compose Material3, Navigation Compose, Room (KSP), OkHttp (+SSE), kotlinx.serialization, coroutines. No DI framework.

## Build / run / test
```bash
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64      # JDK 21 (do not use the default JDK 25)
echo "sdk.dir=$HOME/Android/Sdk" > local.properties       # once
./gradlew assembleDebug testDebugUnitTest lintDebug       # APK: app/build/outputs/apk/debug/app-debug.apk
./gradlew connectedDebugAndroidTest                       # on a device/emulator; needs a dev server on host :3200 (see below)
./gradlew assembleRelease -PserverUrl=https://pos.your-domain.tz   # unsigned, minified, HTTPS-only
```
Dev server (from `../web`): `npm run seed && npm run dev -- -p 3000 -H 0.0.0.0`. Debug builds default to `http://10.0.2.2:3000`
(emulator -> host); the server address is editable on the login screen under **Advanced** and persisted. Debug builds allow cleartext;
release builds do not (manifest `usesCleartextTraffic=false`, and the login screen rejects non-`https://` URLs).
Demo logins: business `DEMO`, `owner/111111`, `manager/222222`, `cashier/333333`, `waiter1/444444`, `kitchen/666666` (SPEC section 8).
Evidence of a real emulator run is in `docs/evidence/` (screenshots; see the list at the end).

## Architecture
```
domain/   pure Kotlin: Models (SPEC section 4, @Serializable), Money (SPEC section 3), Ops (commands -> HTTP request + optimistic effect)
data/api/ ApiClient (OkHttp, Bearer, error JSON mapping, SSE flow)            - no Android types, tested with MockWebServer
data/sync LocalStore/OutboxStore interfaces, ChangeApplier, OutboxFlusher, SyncEngine - no Android types except Log
data/db/  Room: entity(kind,id,json), orders(json + queryable columns), outbox, sync_state(seq); RoomLocalStore
data/session  SessionStore (Keystore AES-GCM encrypted token+staff), Settings (server URL, last user)
data/     OrderCommands (validate + optimistic + enqueue, one transaction), PosRepository (THE UI API)
ui/theme/ Theme.kt (SPEC section 9 token palettes -> Material3 schemes, `accentFill`/`accentButtonColors`), ThemePicker (dialog with live swatches)
ui/       MainActivity -> AppRoot (login vs home) -> ModuleHome (router + PosChrome app bar/banners) -> waiter|counter|kitchen
AppContainer (manual DI, created in PosApp.onCreate) wires everything; the UI only receives PosRepository.
```
Room is the UI's only data source: every read is a Flow over Room. Orders are stored as JSON with indexed columns (status, createdAt,
closedAt); the small catalog (business/staff/category/product/table) is one generic `entity` table - decoded in the repository.

## Sync model (SPEC section 6)
1. **Snapshot**: when there is no stored seq (first login, after 410, after discarding failed commands) `GET /snapshot` replaces local data and stores `seq`.
2. **SSE**: `GET /events?since=seq` (+`Last-Event-ID`), events applied in order in one transaction with the new seq; an event with seq <= stored seq is ignored
   (idempotent; gaps in seq are normal because seq is global across businesses). Reconnect with exponential backoff 1 s -> 30 s, resuming from the stored seq
   (survives process death). `410` -> snapshot. `401` -> session cleared, user returns to login, **outbox kept**.
3. **Outbox**: every command is applied to Room optimistically *and* queued in the same transaction (`OrderCommands`). `OutboxFlusher` replays FIFO:
   2xx removes (and applies the returned order); network/5xx/408/429 keeps and retries with backoff, blocking later entries (order preserved); 401 stops;
   other 4xx marks the entry `failed` (banner with **Discard**), continues, and triggers a re-snapshot so server state wins.
   IDs for orders/items/payments are client UUIDs, so re-sending after a lost response never duplicates anything. A retried `send/bill/void/status`
   that gets 409 is treated as already applied.
4. **Rebase**: server state always wins, but still-pending outbox ops are re-applied on top of every snapshot/event/response for their order
   (`Optimistic.apply`, pure + idempotent), so offline work never disappears from the screen.
5. `ConnectivityManager` callback kicks the flusher/stream immediately when the network returns.
6. `ApiClient` reads response bodies on `Dispatchers.IO`: OkHttp resumes the coroutine on the caller's dispatcher (Main for UI-started calls such as logout) and a chunked body is still read from the socket at that point.

## Using the repository from a module screen
Screens take only `PosRepository`. Read with `repo.xyz.collectAsStateWithLifecycle(initial)`; write with the suspend commands (they throw
`CommandRejected(code)` for local validation failures, codes mirror SPEC: `invalid`, `not_found`, `order_closed`, `overpay`, `forbidden`, `nothing_to_send`, ...).
Show `Money.format(x)` for amounts; never compute VAT yourself (`Order.total/vat/paid` are already filled, optimistic until the server overwrites).

## How a new module / vertical plugs in
- **Replace a placeholder**: edit `ui/waiter/WaiterScreen.kt`, `ui/counter/CounterScreen.kt`, `ui/kitchen/KitchenScreen.kt` (signature `(repo: PosRepository)`).
  The app bar, connection indicator, failed-sync banner and logout come from `PosChrome`; the screen just fills the content area.
- **New module id** (server adds it to `Business.modules` via `verticals.ts`): add the case to `domain/Models.kt: Module`, add a screen under `ui/<name>/`,
  map it in `ui/home/ModuleHome.kt` (`ModuleScreen`, `titleRes/descRes`, `visibleModules` for role mapping) and add EN + SW strings.
- A new vertical needs no Android data-layer change if it only combines existing modules; new entities/endpoints go through `Ops.kt` (command), `ChangeApplier` (event kind) and `PosDatabase`.

## Module screens (`ui/waiter`, `ui/counter`, `ui/kitchen`, shared `ui/common`)
- **Waiter**: floor (tables by zone, free / occupied + total + age / billing, "Ready" badges, takeaway checks) -> order screen. A new order lives in a local cart (saved state) and is only created when it is sent
  to the kitchen (create + send, single-flight), so backing out never leaves empty orders. Drafts of an existing order are real draft items. Sent items are locked for waiters; manager/owner can void them.
- **Counter**: *To pay* (billing first, then open, longest waiting first), *New sale* (quick sale: counter/takeaway; retail = the whole app), *Today* (receipts + **Share summary**). Pay sheet: split payments, keypad, quick cash,
  reference for non-cash, live change; then receipt preview + **Share receipt** (text, built from local data; "Not a TRA fiscal receipt"). Debug builds also log the share text under tag `DELVE_RECEIPT`.
- **Discount** (SPEC section 3): order detail and pay sheet offer **Discount** until the first payment (cashier/manager/owner; never in the waiter module). `DiscountDialog`: 5/10/15/20 % chips
  (`PayMath.percentOf`, half up, the TZS amount is what is sent), typed amount, optional reason (<= 100), live total, **Remove discount**. `Op.SetDiscount` -> `POST /orders/:id/discount`, optimistic
  `withTotals` (discount clamped to the subtotal, VAT on the discounted total). Subtotal / Discount (reason) / Total rows appear only when `discount > 0` (detail, pay sheet, receipt text). Orders from an
  older server decode with `subtotal = Σ lines`, `discount = 0`.
- **Day summary**: Today tab **Share summary** -> `DaySummaryText.build` (business, EAT date, paid orders, gross, VAT, discounts, takings per method with change netted off cash like the server reports) through the same share intent as the receipt.
- **Kitchen**: New / Preparing / Ready (tabs on phones, columns from 720 dp), age colours (>10 min warn, >20 min critical), new-ticket highlight, keeps the screen on.
  **New-ticket sound**: a short `ToneGenerator` beep (no assets) when an item enters `new` after the first list (`newlyNew`, pure); mute/unmute icon on the board, persisted per device (`Settings.kitchenSound`, default on).
- ViewModels (`WaiterViewModel`, `CounterViewModel`, `KitchenViewModel`) are thin: UI state in `SavedStateHandle`, commands through `CommandRunner` (single-flight `run` for Send/Pay/Charge, serialized `queue` for taps; every
  `CommandRejected` code becomes a snackbar via `errorRes`). Pure, unit-tested logic: `Cart`, `PayMath`, `ReceiptText`, `KitchenBoard`, `TableGrouping`, `CounterSort`.
- Run the Compose UI tests (no server needed): `./gradlew connectedDebugAndroidTest -Pandroid.testInstrumentationRunnerArguments.class=com.delve.pos.ui.ModuleScreensUiTest`.
- Evidence of the module run: `docs/evidence/2x`-`6x` (see the list in the engineer report / file names).

## Themes (SPEC section 9)
Per device, chosen from the gear icon in the app bar or **Theme** on the login screen: `carbon` (default), `deep`, `steel`, `mist` (light), `system`
(Mist when the OS is light, else Carbon). Stored as a plain preference (`Settings.themeId`, survives logout); `MainActivity` applies the window
background and system-bar icon style before Compose draws, so there is no flash. Material roles: `primary`/`tertiary`/`error` are *text-safe*
colours (accent-hi, warn, critical, nudged to WCAG AA where a theme needs it, see `Palette.toColorScheme`); accent **fills** (primary buttons,
badges, banners) use `MaterialTheme.colorScheme.accentFill` / `accentButtonColors()`. `ThemeTest` pins every token to the SPEC table and
checks AA on every role pair the screens use. Receipt paper stays black on white in every theme.

## Payment channels
`business.payMethods` (every method: id, the business's own name, whether it asks for a transaction id, on/off, removed) drives the pay sheet and the
names on chips and receipts. Without it (older server) `business.paymentMethods` (enabled ids) does; absent/empty or only unknown ids = all six.
`PaymentMethod` wraps any id, so a payment by a method this build has never heard of still decodes. Apps before 0.5.0
cannot, so the server sends them `card` instead; it knows them by OkHttp's own User-Agent, and this app sends `DELVE-POS/<version>`. A disabled method is rejected locally (`CommandRejected("method_disabled")`) and, if the server disables it
while a payment is queued, the server's 409 `method_disabled` shows a translated message in the failed-sync banner (`failureCode`).
Paid / part-paid orders show their mode(s) of payment as chips (`MethodChips`) on counter rows, in order detail, above the receipt and in the
shared receipt text (one line per payment, split payments list each).

## Security
Token + staff are stored only as AES-256-GCM ciphertext with a non-exportable Android Keystore key (`KeystoreCipher`); an unreadable blob means "logged out".
`allowBackup=false` and data-extraction rules exclude all app data. Release: no cleartext. PIN is never persisted (the keypad holds it in memory, cleared on every failed attempt).
Room data (orders, menu) is not encrypted at rest (it is business data protected by the app sandbox); logout clears it when there is nothing left to sync.

## Tests
`./gradlew testDebugUnitTest` (JVM): Money vectors (SPEC), optimistic ops idempotency, outbox flush classification (MockWebServer: order, 2xx/5xx/4xx/401/408/429/network, 409-on-retry),
event application (idempotency, ordering, stale versions, rebase, snapshot), SSE parsing + `since`/`Last-Event-ID` resume, SyncEngine loop (snapshot -> SSE -> reconnect resume -> 410 -> 401 -> backoff), command validation.
`connectedDebugAndroidTest`: real Room + live server: an order + cash payment taken while the server is unreachable syncs exactly once when it returns.

## Evidence (`docs/evidence/`)
`01-login`, `03b-wrong-pin-error`, `08-owner-module-picker`, `04-after-login` (snapshot + Live), `05`/`06` (process restart resumes with persisted seq; order created on the host
via curl appears live), `09`/`10` (offline indicator, Swahili), `11` (reconnect), `12` (release build rejects `http://`).
`80`-`84` theme picker (login, each theme) and the light login; `85`-`88` Mist: new sale, M-Pesa split pay sheet, Today list with method chips, receipt
with "Paid by M-Pesa, Cash"; `89`-`92` Carbon: in-app picker, same receipt, pay sheet after the server disabled Card + HaloPesa (only enabled channels offered).
`93`-`98` discount + day summary: dialog (10 %, reason), order detail and pay sheet with Subtotal / Discount / Total, receipt with the discount rows, Today tab **Share summary** and the share sheet;
`99`-`101` kitchen: sound toggle on, a new ticket arriving (tone played), muted.

## Out of scope / known gaps
No TRA fiscal integration, direct mobile-money/card APIs, inventory, split-item bills, multi-branch (SPEC section 10). Sync only runs while the app process is alive
(no WorkManager/foreground service: outbox flushes when the app is opened/foreground), so the device that prints for everyone must keep DELVE open (it keeps the screen on). Printing: SPEC section 9, code in `print/` and `ui/print/`, its own Room database `delve-print.db`. Room has no migrations yet (schema v1 exported to `app/schemas`):
add real migrations before changing the schema - never `fallbackToDestructiveMigration` (it would drop the outbox).
