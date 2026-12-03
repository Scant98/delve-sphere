import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Carousel, type Slide } from "@/components/site/carousel";
import Link from "next/link";
import { DemoBand, Marquee, MoreGrid } from "@/components/site/blocks";
import { Words } from "@/components/site/words";
import { Container, Glyph, GLYPH, RisingPhone } from "@/components/site/parts";
import { Stats } from "@/components/site/stats";
import { PRODUCTS } from "@/lib/site";
import { HeroReel } from "@/components/site/hero-reel";
import { ReasonTabs, type Reason } from "@/components/site/tabs";

export const metadata: Metadata = {
  title: { absolute: "DELVE · Point of sale for restaurants and shops in Tanzania" },
  description: "Orders, kitchen, payments and books in one system for restaurants and shops in Tanzania. Works offline, in Swahili and English.",
};

const SLIDES: Slide[] = [
  { title: "Take orders at the table", body: "Pick the table, add dishes and notes, and send the order to the kitchen in one tap.", img: "/site/waiter-cart.webp", alt: "Waiter app with an order for table T3 ready to send to the kitchen", tone: "bg-[linear-gradient(155deg,#00585a,#00181a_80%)]" },
  { title: "The kitchen sees it at once", body: "Tickets land on the kitchen board with a beep, then move from new to preparing to ready.", img: "/site/kitchen-board.webp", alt: "Kitchen board showing a new counter sale ticket", tone: "bg-[linear-gradient(155deg,#0a2b2d,#00181a_75%)]" },
  { title: "Get paid any way", body: "Cash, M-Pesa, Tigo Pesa, Airtel Money, HaloPesa or card. Split one bill across several.", img: "/site/pay-mpesa-split.webp", alt: "Pay sheet taking part of a bill by M-Pesa with its transaction reference", tone: "bg-[linear-gradient(155deg,#00777a,#00383a_80%)]" },
  { title: "Receipts in a tap", body: "Share a receipt from the phone, or print it from the back office.", img: "/site/receipt.webp", alt: "Receipt preview for a sale paid partly by M-Pesa and partly in cash", tone: "bg-[linear-gradient(155deg,#00585a,#00181a_80%)]" },
  { title: "Books that keep themselves", body: "Every payment posts to the ledger as it happens, so the statements always agree with the till.", img: "/site/statements-pl.webp", alt: "Profit and loss statement in the DELVE back office", tone: "bg-[linear-gradient(155deg,#0a2b2d,#00181a_75%)]", screen: { width: 696, height: 562 } },
];

const REASONS: Reason[] = [
  { id: "offline", label: "Works offline", title: "Keeps selling when the internet drops", body: "Orders and payments are saved on the phone first. When the network comes back, everything syncs by itself.", points: ["Waiter, counter and kitchen keep working offline", "Syncs on its own when the connection returns", "A payment sent twice is only recorded once"], img: "/site/offline-pending.webp", alt: "Waiter app marked offline with an order waiting to sync" },
  { id: "live", label: "Live everywhere", title: "Every screen up to date as it happens", body: "An order sent from one phone appears on the kitchen board, the counter and the back office straight away.", points: ["Waiters see the moment a dish is ready", "Owners follow the day's takings from anywhere", "Signed webhooks feed your own systems"], img: "/site/order-ready.webp", alt: "Waiter's order screen with an item marked ready by the kitchen" },
  { id: "language", label: "Swahili & English", title: "Speaks your team's language", body: "Each phone runs in Swahili or English, so every member of staff works in the language they know best.", points: ["Every screen in Swahili or English", "Prices in TZS with VAT worked out", "Receipts shared as text from the phone"], img: "/site/swahili-receipt.webp", alt: "Receipt in Swahili for a shop sale" },
  { id: "roles", label: "Staff roles", title: "The right access for each person", body: "Owners, managers, cashiers, waiters and kitchen staff each sign in with their own PIN and see only their part.", points: ["Only managers and owners can void a sent item", "Discounts stay with cashiers and above", "Switch off a login the moment someone leaves"], img: "/site/roles.webp", alt: "Owner choosing between the waiter, counter and kitchen modules" },
];

const METHODS = ["Cash", "M-Pesa", "Tigo Pesa / Mixx by Yas", "Airtel Money", "HaloPesa", "Card"];

const TRUST = [
  { title: "Each business sealed off", body: "One business can never see another's orders, staff or books." },
  { title: "A PIN for every person", body: "Everyone signs in as themselves, so every sale has a name on it." },
  { title: "Nothing changes quietly", body: "Every change is written to a log at the moment it happens." },
  { title: "Never charged twice", body: "A payment retried after a dropped connection is recorded once." },
  { title: "Books that match the till", body: "Sales post to the ledger in the same step as the payment." },
  { title: "Connect your own systems", body: "Signed webhooks send each change to the tools you already use." },
];

const STATS = [
  { value: 6, label: "Ways to get paid", body: "Cash, four mobile money wallets and card." },
  { value: 5, label: "Staff roles", body: "Each person signs in with their own PIN." },
  { value: 2, label: "Languages on the phones", body: "Swahili and English, chosen per phone." },
  { value: 15, label: "Checks before a month closes", body: "So the figures you report stay put." },
];

const TICKER = ["Works offline", "Swahili and English", "M-Pesa", "Tigo Pesa / Mixx by Yas", "Airtel Money", "HaloPesa", "Cash", "Card", "Split bills", "Kitchen board", "A PIN for every person", "VAT worked out", "Payroll", "Stock", "Month-end checks", "Signed webhooks"];

const delay = (ms: number) => ({ "--delay": `${ms}ms` }) as CSSProperties;

export default function Home() {

  return (
    <>
        <HeroReel />

        {/* Ticker */}
        <section aria-label="What DELVE does" className="border-b border-ink/10 bg-paper py-8"><Marquee rows={[TICKER]} /></section>

        {/* Platform */}
        <section id="platform" className="scroll-mt-[4.5rem] overflow-hidden bg-band py-20 md:py-28">
          <Carousel slides={SLIDES}>
            <h2 className="max-w-[24ch] text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-5xl">From the table to the books</h2>
            <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-ink-soft">One system connects every phone, tablet and laptop in the business. A sale made anywhere shows up everywhere.</p>
            <Link href="/how-it-works" className="group mt-6 inline-flex items-center gap-2 font-semibold text-sea">Follow an order through DELVE<Glyph d={GLYPH.right} className="size-4 transition-transform group-hover:translate-x-1" /></Link>
          </Carousel>
        </section>

        {/* In numbers */}
        <section className="bg-reef py-20 text-white md:py-24">
          <Container>
            <h2 data-reveal className="max-w-[24ch] text-[1.9rem] font-semibold leading-[1.15] tracking-[-0.015em] md:text-[2.4rem]"><Words text="One system, built around how you work" /></h2>
            <div data-reveal style={delay(80)} className="mt-12"><Stats items={STATS} /></div>
          </Container>
        </section>

        {/* Why */}
        <section id="why" className="scroll-mt-[4.5rem] bg-ink py-20 text-white md:py-28">
          <Container>
            <h2 data-reveal className="max-w-[22ch] text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-5xl"><Words text="Why owners choose DELVE" /></h2>
            <div data-reveal style={delay(80)}><ReasonTabs reasons={REASONS} /></div>
          </Container>
        </section>

        {/* Payments */}
        <section id="payments" className="scroll-mt-[4.5rem] py-20 md:py-28">
          <Container className="grid items-center gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
            <div data-reveal>
              <h2 className="max-w-[16ch] text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-[2.75rem]"><Words text="Takes the money your customers already use" /></h2>
              <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-ink-soft">Each business switches on the methods it accepts. Split one bill across several, and every receipt and report shows how it was paid.</p>
              <p className="mt-6 max-w-[46ch] text-sm leading-relaxed text-ink-soft">DELVE records each payment and its reference. It does not move the money.</p>
              <Link href="/payments" className="group mt-7 inline-flex items-center gap-2 font-semibold text-sea">More about payments<Glyph d={GLYPH.right} className="size-4 transition-transform group-hover:translate-x-1" /></Link>
            </div>
            <ul data-reveal style={delay(100)} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {METHODS.map((m, i) => (
                <li key={m} style={{ "--i": i } as CSSProperties} className="tile-cycle flex h-28 items-center justify-center rounded-2xl bg-card px-4 text-center text-lg font-semibold leading-snug text-balance ring-1 ring-ink/10 md:h-32">{m}</li>
              ))}
            </ul>
          </Container>
        </section>

        {/* Trust */}
        <section id="trust" className="bg-reef py-20 text-white md:py-24">
          <Container>
            <div data-reveal>
              <p className="text-lg font-medium text-brand-hi">Security</p>
              <h2 className="mt-2 max-w-[26ch] text-[1.9rem] font-semibold leading-[1.15] tracking-[-0.015em] md:text-[2.4rem]"><Words text="Built to be trusted with your money and your numbers" /></h2>
              <Link href="/trust" className="group mt-6 inline-flex items-center gap-2 font-semibold text-brand-hi">How DELVE keeps things right<Glyph d={GLYPH.right} className="size-4 transition-transform group-hover:translate-x-1" /></Link>
            </div>
            <ul data-reveal style={delay(100)} className="mt-14 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {TRUST.map((t) => (
                <li key={t.title} className="border-l border-brand-hi/40 pl-6">
                  <h3 className="text-[0.95rem] font-medium text-brand-hi">{t.title}</h3>
                  <p className="mt-2 text-lg leading-snug text-white/90">{t.body}</p>
                </li>
              ))}
            </ul>
          </Container>
        </section>

        {/* Businesses */}
        <section id="businesses" className="scroll-mt-[4.5rem] py-20 md:py-28">
          <Container>
            <h2 data-reveal className="max-w-[26ch] text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-5xl"><Words text="Made for restaurants and shops" /></h2>
            <div className="mt-12 grid gap-6 md:grid-cols-2">
              <Link href="/restaurants" data-reveal className="group flex flex-col overflow-hidden rounded-2xl bg-lagoon text-white transition-[translate,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_2rem_3rem_-2rem_rgb(0_24_26/0.6)]">
                <div className="p-8 md:p-10">
                  <h3 className="text-2xl font-semibold tracking-[-0.015em] md:text-3xl">Restaurants and cafés</h3>
                  <p className="mt-3 max-w-[40ch] text-lg leading-relaxed text-white/80">Waiters take orders at the table, the kitchen works from a live board, and the counter takes payment.</p>
                  <span className="mt-5 inline-flex items-center gap-2 font-semibold text-brand-hi">For restaurants<Glyph d={GLYPH.right} className="size-4 transition-transform group-hover:translate-x-1" /></span>
                </div>
                <RisingPhone src="/site/restaurant-floor.webp" alt="Floor plan of tables inside and outside" className="mt-auto h-[20rem] transition-transform duration-500 group-hover:-translate-y-2 md:h-[24rem]" />
              </Link>
              <Link href="/shops" data-reveal style={delay(100)} className="group flex flex-col overflow-hidden rounded-2xl bg-band transition-[translate,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[0_2rem_3rem_-2rem_rgb(0_24_26/0.45)]">
                <div className="p-8 md:p-10">
                  <h3 className="text-2xl font-semibold tracking-[-0.015em] md:text-3xl">Shops and dukas</h3>
                  <p className="mt-3 max-w-[40ch] text-lg leading-relaxed text-ink-soft">A fast counter with search, categories and receipts. No tables or kitchen, nothing you don&apos;t need.</p>
                  <span className="mt-5 inline-flex items-center gap-2 font-semibold text-sea">For shops<Glyph d={GLYPH.right} className="size-4 transition-transform group-hover:translate-x-1" /></span>
                </div>
                <RisingPhone src="/site/shop-counter.webp" alt="Shop counter with a product search and grocery items" className="mt-auto h-[20rem] transition-transform duration-500 group-hover:-translate-y-2 md:h-[24rem]" />
              </Link>
            </div>
          </Container>
        </section>

        {/* Explore */}
        <section id="features" className="scroll-mt-[4.5rem] bg-band py-20 md:py-28">
          <Container><MoreGrid title="Explore the platform" items={PRODUCTS} /></Container>
        </section>

        <DemoBand />
    </>
  );
}
