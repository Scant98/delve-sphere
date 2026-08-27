# DELVE Sphere — Mobile (UI prototype)

The "pane of glass" for DELVE-managed sites: Network, Vision (cameras),
Access control, IoT and now **POS** in one app. This pass is **UI only** —
every screen runs on mock data in `lib/data/mock_data.dart`. No gRPC/REST
calls, no auth, no persistence yet.

## Design system

Built directly from `DELVE_Executive_Brand_Book.pdf`, section 10 (Visual
Identity):

- **Palette** — `lib/theme/app_colors.dart`: Delve Teal `#00989B`, Abyss
  `#00181A`, Deep Current `#00585A`, Mist Grey `#DCDEDD`, Signal Grey
  `#99A2A1`. Dark-first: Abyss is the base surface, teal is reserved for
  live signals, alerts and actions — never used as a flat background fill.
- **Type** — `lib/theme/app_text_styles.dart`: bold, tight-tracked headlines;
  humanist body copy; monospace for model codes / device IDs.
- **Motif** — `lib/widgets/sonar_mark.dart`: the brand's "Sonar" concentric
  rings, used on the splash and login screens.
- **Shape language** — rounded cards (20px) and pill buttons throughout,
  per the brand book's "rounded geometry... engineering warmth."

## Screens

- Splash → Login (`screens/auth`)
- Dashboard / Overview — stat tiles, quick actions, live alert feed, sites
- Sites list → Site detail (tabbed: Network / Vision / Access / IoT)
- Vision — camera grid with site filter, camera detail w/ mock playback
  controls (snapshot, record, talk, PTZ)
- Access — doors grouped by site with lock/unlock toggles
- **POS** (`screens/pos`) — the fifth Sphere service:
  - `PosScreen` — cross-site rollup (terminals online, sales today) and a
    terminals-by-site list, same grouping pattern as Access.
  - `PosRegisterScreen` — the actual register/checkout UI: category filter,
    product grid, running cart, payment-method sheet. One widget tree
    renders as three shells by width, not by platform: a **mobile** hand-off
    register (catalog list + slide-up cart sheet, <700px), a **desktop /
    computer** back-office register, and a **POS terminal** register
    (catalog + cart side-by-side, ≥700px) — the same build that runs on a
    phone runs unmodified as the primary UI on Android-based terminal
    hardware (PAX/Sunmi-class devices).
  - Presets ship for three verticals sharing one register engine —
    restaurant (table-based tickets), retail shop (walk-in customers, SKU +
    stock), industrial (work-order-based bulk/parts sales) — selected per
    terminal, not per build.
  - Also reachable from a site's detail view as a fifth tab (Network /
    Vision / Access / **POS** / IoT).
- Alerts — severity-filterable feed
- Profile — account, service tier, settings

## Running it

`flutter pub get`, `flutter analyze` (0 issues) and `flutter test` all pass
in this environment. It has not been run on a device/emulator here — no
`flutter create` native shells have been generated, so there's no target to
launch yet. To run it:

```bash
cd delve_sphere_app
# android/ios cover phone + POS terminal hardware (most terminals run Android);
# windows/macos/linux cover the desktop/back-office build.
flutter create --org com.smartbricks.delve --platforms=android,ios,windows,macos,linux .   # generates the native shells (first time only)
flutter pub get
flutter run
```

## Next steps (not started)

- Wire `lib/data/mock_data.dart` calls to the real gRPC/REST client once the
  Go/ECS backend exposes endpoints.
- Real camera streaming (RTSP/WebRTC player) behind `CameraThumb` /
  `CameraDetailScreen`.
- Auth (token storage, biometric unlock) behind `LoginScreen`.
- Push notifications for the Alerts feed.
- App icon / splash generation from `assets/images/delve_mark.png` via
  `flutter_launcher_icons` once the native shells exist.
- POS: receipt printing (ESC/POS over USB/Bluetooth) and cash-drawer kick
  behind the `_PaymentSheet` confirm step, barcode-scanner input for retail
  and industrial catalogs, offline queueing for sales taken with no
  connectivity, and a real per-terminal product catalog (today's
  `MockData.posProducts` is one flat mock list per vertical, not per site).
