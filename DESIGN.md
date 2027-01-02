# Design

Two visual systems share one brand. The **app** (back-office web + Android POS) is dark-first with per-device themes. The **website** (`web/src/app/(site)`) has a fixed light palette of its own. Source of truth for values: `web/src/app/globals.css` (web) and `SPEC.md` §9 (both apps).

## Visual theme

- **App (Delve theme, the default on the web):** a white room with a deep green side menu. White cards lifted by a soft green shadow, mint behind what belongs together, flat gold only for what waits or for today, never mixed into another colour. The other themes stay as they were:
- **App (the dark themes):** a quiet, deep-teal workroom. Dark surfaces stacked by lightness (abyss → surface → raised), hairline borders, one accent (Delve Teal) for actions and "live". Status colour only for state: warn (amber) and critical (rose).
- **Website:** light paper and ink with the same teal family. Big real screenshots of the product, motion that explains how things work (page heroes, one scroll-pinned story), never decoration for its own sake.

## Colour

App tokens (Tailwind `@theme`, overridden per `html[data-theme]`: `carbon` default, `deep`, `steel`, `mist` light):

| Token | Carbon | Role |
|---|---|---|
| `abyss` | `#00181A` | page background, input fill |
| `surface` | `#041F21` | cards, sidebar |
| `raised` | `#0A2B2D` | hover, nested emphasis |
| `line` | `#12403F` | borders, dividers |
| `mist` | `#DCDEDD` | body text |
| `signal` | `#99A2A1` | secondary text (AA on every surface) |
| `teal` / `teal-hi` | `#00989B` / `#19B5B8` | action fill / accent text, focus, active nav |
| `warn` / `crit` | `#D9A441` / `#D27979` | needs attention / failed or refused |
| `on-accent` | `#00181A` | text on teal or crit fills |

Website tokens (fixed, never the app tokens): `paper #F6F8F8`, `band #E5ECEB`, `card #FDFEFE`, `ink #00181A`, `ink-soft #3E4F4E`, `sea #00777A`, `lagoon #00585A`, `reef #0A2B2D`, `brand #00989B`, `brand-hi #19B5B8`, `fog #DCDEDD`.

Store tokens (`/hardware`, `store.css`): white page and one green, WhatsApp's `#25D366`, as a button fill with dark text `#06281A`; `#0B7A3B` is the same green for links, icons and selected text on white. No blue.

Rules: every text pair clears WCAG AA 4.5:1 in all four themes; receipts stay black on white in every theme; teal means "act" or "live", never decoration.

## Typography

Onest for everything (`web/src/app/fonts`), with the system sans behind it; system mono only for receipts, whose columns must line up, and for secrets and code. Four weights: 300 for subtitles and descriptions, 400 for text, 500 for controls, 600 for titles and figures. Quiet text (`text-signal`) is light by itself. Numbers use `tabular-nums`. Money is `TZS 12,500` (grouping commas, no decimals). Hierarchy by size and weight (600 for headings), not colour. Headings use `text-wrap: balance`.

## Shape and spacing

- Radius: inputs and buttons `rounded-xl` (12 px), cards `rounded-2xl` (16 px), pills `rounded-full`. Android 16–20 dp.
- Touch targets: ≥ 44 px on web (`min-h-11`), 48 dp on Android; desktop nav may drop to 36 px.
- Page column `max-w-6xl`, padding 16 px mobile / 24 px desktop.

## Components (web: `web/src/components/ui.tsx`, books: `components/books/bits.tsx`)

`Button` (primary / secondary / ghost / danger, `small`, `busy`), `Card`, `PageHeader`, `Badge` (neutral / teal / warn / crit), `Field` + `Input` / `Select` / `Toggle`, `Modal`, `Confirm`, `Notice`, `Empty`, `ErrorState`, `Loading`; books add `Table` / `Th` / `Td`, `Tabs`, `Stat`, `MoneyInput`, `DateField`, `FormShell`, `BooksGate`. Reuse these before writing new primitives.

## Layout

Back-office: sticky 15 rem sidebar on desktop (groups: Home · Till · Business · HR · System), top bar + slide-down menu on mobile. Home leads with today and a short "needs your attention" list; deeper pages are tables with a plain-words summary on top.

Admin (`/admin`, `/admin/store`): one frame, `components/admin/frame.tsx`, with the same sidebar pattern (POS software · Store). Businesses that need a payment come first. Never show a business's sales there.

## Tables page (`/tables`, `web/src/components/floor/`)

A floor plan seen from straight above, one zone at a time. The workspace is white in every theme (`.white` in `components/white.css` takes the Mist tokens) so the furniture always looks the same; the shell around it follows the theme. Photographs in `public/floor/` exist for round/2, square/4 and long/6, all at the same scale (a chair is 55 cm); any other table is a plain shape with its seats written on it. Names, states and hit areas are screen-size elements on top, never part of the picture. States always pair an icon and a word with the colour. `.fp-metal` is for the one main action in view, `.fp-glass` only for what floats over the floor, and both turn solid for reduced transparency. Selecting a table (service) and `Edit layout` (owner, manager) are separate; nothing in the editor is stored until Save. Landmarks (counter, bar, kitchen, entrance, toilets) are drawn quieter than tables, carry a word, and are shown only where somebody has placed them.

The status counts are the filters: one is on at a time in dark metallic teal, with Show all beside it. The second line on a table can be its status, the time since its check opened, or its bill; the name and the state icon always stay. DELVE does not count seated guests, reservations or cleaning, so none of these is shown. The list has the same records, states and actions, over all areas. While the live stream is lost, a notice says since when and the plates turn dashed. Waiters use the same floor on the till (`components/pos/waiter.tsx`) once a layout is saved: one tap opens the order.

## Deliveries (till, `web/src/components/pos/deliveries.tsx`) and the rider's phone (`/rider`)

Work is grouped by where it stands: cooking, ready to go, on the way, delivered; inside a group the earliest promise comes first. Time left is teal, amber from 10 minutes, red when late, always with the words. Food photographs lead the order; once a rider is out, Google's map takes their place. The one next action is always in view at the bottom. Movement is small and says something: a new card slides in, the current step fills, a rider glides to a new position; all of it stops with reduced motion. A place that has not been heard from for 90 seconds is faded and says how old it is.

The rider's page uses the white workspace in every theme, large targets, and one main action per order. It asks for the location only after a tap, and says plainly who sees it and when it stops.

## Menu page (`/menu`, `web/src/components/menu.tsx`)

For owners and managers. Same white workspace. A sticky glass bar holds the categories (chosen one in dark metallic teal), search and the availability filter. Dishes are cards of one height with the name and price always in the same place, so prices can be compared down a column; a photograph sits on the right when there is one, and a dish without a photograph is plain text, never a placeholder. Choosing a card opens its details; availability can be switched on the card itself. Dish photographs are DELVE's own cut-outs in `public/menu/`, matched to exact dish names in `lib/dish-photos.ts`: add a name there only when the photograph shows that dish. The same photographs, in a small size (`public/menu/small`), stand on the till's product tiles and beside dishes in order lines, on the kitchen boards, in order details and in Top products (`components/dish.tsx`). They never replace a name and never appear on receipts; in a list, a dish without one keeps an empty place so names stay in line. The till saves them for offline use: list every new file in `public/pos-sw.js`. A photograph the business adds itself (on `/menu`) always comes first; it is cut to a square, fills its place with rounded corners, and the till keeps it too.

## Sign in and signup (`/login`, `/signup`, `web/src/components/auth/`)

Always white and warm neutrals, whatever the theme. Same typeface as everywhere (Onest). `/login` is an opaque white form (40%) beside a photograph (60%). `/signup` is a glass progress bar over a warm wall with an opaque form card, beside the second photograph. Glass (`.auth-glass`) is only for the progress bar and for the frame around a real DELVE screen; forms, messages and main buttons stay solid, and it turns solid without blur support or with reduced transparency. Photographs are real ones supplied by DELVE, named in `lib/auth-photos.ts`; until one is there, its side shows a DELVE screen on the wall.

The steps of `/signup` are the server's own: a key that checks out (Verify), a key used up for a PIN and a session (Account), saved business details (Restaurant). `/activate` leads there. There is no public self-registration: DELVE registers the business and gives the owner a key.

## Motion

Short colour/opacity transitions in the app (state changes, live indicator pulse). The home page is a scroll-driven 3D restaurant (`web/src/app/(delve)/restaurant-scene.ts`, with kitchen and bar equipment in `restaurant-props.ts` and the trees in `restaurant-trees.ts`): street, front door, dining room, counter, kitchen, office, then the whole building at night. It follows one order from the table to the books, with still pictures of each room (`public/delve/tour/`) for reduced motion and browsers without WebGL. Phones and tablets never run the 3D, because it can use more memory than they allow a page: held upright they play a film of the same walk rendered beforehand, moved by scrolling (`phone-walk.ts`, `public/delve/tour/phone/`), framed close to the building, or fewer frames as pictures where the film cannot be decoded. An opening screen (`loader.tsx`) covers the page until the walk is ready: the DELVE mark fills with what has really arrived, then the page is uncovered along the slant of the mark. It waits for the 3D with every room drawn once, or on phones the first stretch of film, offers "Open without waiting" after 5 seconds, opens by itself after 25, and simply fades for reduced motion. If the 3D is not ready by then, the still pictures stand in. The screens in it are real captures of the restaurant demo in the light Mist theme (`till-restaurant`, `waiter-tables`, `kitchen-tickets` and `restaurant-reports` in `public/site/`); the counter is drawn at double detail when the camera rests there. The text cards and room menu over the scene are light frosted glass with dark text (asked for by the owner); they are glass on every device, and turn solid white only when someone has asked their device for reduced transparency. After changing the scene run `npm run capture-tour`, which also makes the wide stills. The POS website is three pages (`/software`, `/software/selling`, `/software/back-office`) plus `/developers`; tell each fact on one page only. It uses the motion kit in `components/site/` (scene heroes, the scroll-pinned order story, word reveals) with ease-out curves. Every animation has a `prefers-reduced-motion` alternative; reveals enhance content that is already visible. Scroll-driven animations need `overflow-clip`, not `overflow-hidden`, on ancestors.

## Don't

Side-stripe accent borders, gradient text, decorative glass, hero-metric tiles, identical icon-card grids, uppercase eyebrows over every section, accounting jargon in labels.

## The Delve look (`components/delve.css`, `components/bits.tsx`)

- `Ring` is Delve AI: colour flows inside a clear tube while the light on the glass stays still; it turns faster while it thinks. Use it for nothing else.
- `.lg` is a drop of glass for what floats (the clock, the AI button); `.lg-soft` is a quarter of it, for tiles. Charts are glass tubes in the theme's `--chart-1…5`, with `--gold` for today or the peak.
- Things arrive once (`.arrive`, `Count`), then stay still. All of it stops with reduced motion.
- Home: a welcome with DELVE's own dish photographs (restaurants only), a briefing, what is happening right now from the live stream, sales, then what needs doing.
- Delve AI's panel is small light text on white with fruits and foods drawn faintly behind (`public/delve-food.svg`). Every answer says where its figures come from; one that looks like a judgement of a person says it is a reason to ask, not proof.

## The guest's page (`/g`, `components/guest.tsx`, `guest.css`)

Its own look in every theme: warm paper to sage green, near-black buttons, Instrument Sans beside Instrument Serif Italic. Dishes are upright photographs on the café's table (`public/guest`, listed in `lib/dish-photos.ts`) on a shelf of leaning cards. A page comes in from the right while the one below steps back; the phone's Back button goes one page back. Show only what DELVE knows: no cooking time before staff promise one, no allergens, no payment by phone. A business's own photograph always comes first.

## Clear glass, no borders (the app, not the public website)

- One lens (`web/src/components/glass.tsx`) answers every hover and press, and carries a choice from its old place to the new one in about half a second, then settles into a soft pill. The middle stays clear; only the rim bends what is behind it, most while it moves. It never takes a click.
- Put `<Glass />` once on a new page of the app. Its marker also switches the borderless look on (end of `globals.css`): line colours go transparent, what only a line set apart gets a soft fill, what only a line warned of gets a soft glow. Add `keep-line` where the line itself is the meaning, and `data-no-glass` where the lens must not go.
- Bending needs Chromium and a device that keeps up; others get the same lens without it. It stands still for people who ask for less motion, lines come back for more contrast, and printed paper keeps its lines.
