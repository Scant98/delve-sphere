import type { CSSProperties } from "react";
import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { Carousel, type Slide } from "@/components/site/carousel";
import { btn, Container, DEMO_HREF, Glyph, GLYPH, Phone, RisingPhone } from "@/components/site/parts";
import { MobileMenu } from "@/components/site/mobile-menu";
import { RevealOnScroll } from "@/components/site/reveal";
import { ReasonTabs, type Reason } from "@/components/site/tabs";

const figtree = Figtree({ subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { absolute: "DELVE · Point of sale for restaurants and shops in Tanzania" },
  description: "Orders, kitchen, payments and books in one system for restaurants and shops in Tanzania. Works offline, in Swahili and English.",
};

const NAV = [
  { href: "#platform", label: "Platform" },
  { href: "#why", label: "Why DELVE" },
  { href: "#payments", label: "Payments" },
  { href: "#businesses", label: "Restaurants & shops" },
  { href: "#features", label: "Features" },
];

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

const FEATURES = [
  { icon: GLYPH.tables, title: "Waiter app", body: "Tables, orders and notes, sent straight to the kitchen." },
  { icon: GLYPH.receipt, title: "Counter", body: "Quick sales, split payments, change and receipts." },
  { icon: GLYPH.kitchen, title: "Kitchen board", body: "New, preparing and ready, with a beep for each new ticket." },
  { icon: GLYPH.live, title: "Live back office", body: "Takings, open orders and staff, as they happen." },
  { icon: GLYPH.statements, title: "Statements", body: "Profit and loss, balance sheet and cash flow, always current." },
  { icon: GLYPH.stock, title: "Stock", body: "Purchases, counts and what each sale uses up." },
  { icon: GLYPH.people, title: "People and pay", body: "Staff, absences and payroll with PAYE, NSSF, WCF and SDL." },
  { icon: GLYPH.tax, title: "Tax", body: "VAT returns and income tax, worked out from your books." },
];

const delay = (ms: number) => ({ "--delay": `${ms}ms` }) as CSSProperties;

export default async function Home() {
  const signedIn = (await cookies()).has("delve_session");
  // SITE_ONLY=1: public website preview with the POS switched off, so there is nothing to log in to.
  const account = process.env.SITE_ONLY === "1" ? null : signedIn ? { href: "/live", label: "Open back office" } : { href: "/login", label: "Log in" };

  return (
    <div className={`site min-h-dvh bg-paper text-ink ${figtree.className}`}>
      <RevealOnScroll />

      <header className="sticky top-0 z-40 border-b border-ink/10 bg-paper/90 backdrop-blur-md">
        <Container className="flex h-[4.5rem] items-center gap-6 lg:gap-10">
          <Link href="/" aria-label="DELVE home" className="shrink-0">
            <Image src="/site/logo-ink.png" alt="DELVE" width={642} height={96} priority className="h-[1.4rem] w-auto" />
          </Link>
          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex gap-7 text-[0.95rem] text-ink-soft">
              {NAV.map((n) => <li key={n.href}><a href={n.href} className="transition-colors hover:text-ink">{n.label}</a></li>)}
            </ul>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {account && <Link href={account.href} className={`${btn.navOutline} max-sm:hidden`}>{account.label}</Link>}
            <a href={DEMO_HREF} className={`${btn.navInk} max-sm:hidden`}>Book a demo</a>
            <MobileMenu>
              {NAV.map((n) => <a key={n.href} href={n.href} className="block rounded-xl px-4 py-3 text-ink hover:bg-band">{n.label}</a>)}
              {account && <Link href={account.href} className="block rounded-xl px-4 py-3 text-ink hover:bg-band sm:hidden">{account.label}</Link>}
              <a href={DEMO_HREF} className={`${btn.navInk} mt-2 w-full`}>Book a demo</a>
            </MobileMenu>
          </div>
        </Container>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden bg-ink text-white">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(55%_65%_at_78%_60%,rgb(0_152_155/0.30),transparent_70%)]" />
          <Container className="relative grid gap-6 pt-16 md:pt-20 lg:min-h-[41rem] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-10 lg:pt-0">
            <div className="lg:self-center lg:pb-10">
              <h1 className="rise max-w-[9.5em] text-[2.6rem] font-semibold leading-[1.04] tracking-[-0.025em] sm:text-5xl lg:text-[3.6rem]">Your whole business in one system</h1>
              <p className="rise mt-6 max-w-[42ch] text-lg leading-relaxed text-fog/85" style={delay(90)}>Orders, kitchen, payments and books, live on every phone and laptop. Keeps selling when the internet drops.</p>
              <div className="rise mt-9 flex flex-wrap gap-3" style={delay(180)}>
                <a href={DEMO_HREF} className={btn.brand}>Book a demo</a>
                <a href="#platform" className={btn.ghostLight}>See how it works</a>
              </div>
            </div>
            <div className="relative flex h-[23rem] justify-center sm:h-[30rem] lg:h-auto">
              <Phone src="/site/waiter-floor-live.webp" alt="Waiter app floor plan with occupied tables and a ready order" priority className="rise absolute left-[2%] top-16 w-[38%] max-w-[15.5rem] -rotate-[7deg] sm:left-[8%] lg:top-28" />
              <Phone src="/site/kitchen-new-ticket.webp" alt="Kitchen board with new tickets" priority className="rise absolute right-[2%] top-16 w-[38%] max-w-[15.5rem] rotate-[7deg] sm:right-[8%] lg:top-28" />
              <Phone src="/site/counter-cash-change.webp" alt="Counter taking cash and working out the change" priority className="rise absolute top-4 z-10 w-[42%] max-w-[17rem] lg:top-14" />
            </div>
          </Container>
        </section>

        {/* Platform */}
        <section id="platform" className="scroll-mt-[4.5rem] overflow-hidden bg-band py-20 md:py-28">
          <Carousel slides={SLIDES}>
            <h2 className="max-w-[24ch] text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-5xl">From the table to the books</h2>
            <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-ink-soft">One system connects every phone, tablet and laptop in the business. A sale made anywhere shows up everywhere.</p>
          </Carousel>
        </section>

        {/* Why */}
        <section id="why" className="scroll-mt-[4.5rem] bg-ink py-20 text-white md:py-28">
          <Container>
            <h2 data-reveal className="max-w-[22ch] text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-5xl">Why owners choose DELVE</h2>
            <div data-reveal style={delay(80)}><ReasonTabs reasons={REASONS} /></div>
          </Container>
        </section>

        {/* Payments */}
        <section id="payments" className="scroll-mt-[4.5rem] py-20 md:py-28">
          <Container className="grid items-center gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
            <div data-reveal>
              <h2 className="max-w-[16ch] text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-[2.75rem]">Takes the money your customers already use</h2>
              <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-ink-soft">Each business switches on the methods it accepts. Split one bill across several, and every receipt and report shows how it was paid.</p>
              <p className="mt-6 max-w-[46ch] text-sm leading-relaxed text-ink-soft">DELVE records each payment and its reference. It does not move the money.</p>
            </div>
            <ul data-reveal style={delay(100)} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {METHODS.map((m, i) => (
                <li key={m} className={`flex h-28 items-center justify-center rounded-2xl px-4 text-center text-lg font-semibold leading-snug text-balance md:h-32 ${i === 1 ? "bg-lagoon text-white" : "bg-card ring-1 ring-ink/10"}`}>{m}</li>
              ))}
            </ul>
          </Container>
        </section>

        {/* Trust */}
        <section id="trust" className="bg-reef py-20 text-white md:py-24">
          <Container>
            <div data-reveal>
              <p className="text-lg font-medium text-brand-hi">Security</p>
              <h2 className="mt-2 max-w-[26ch] text-[1.9rem] font-semibold leading-[1.15] tracking-[-0.015em] md:text-[2.4rem]">Built to be trusted with your money and your numbers</h2>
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
            <h2 data-reveal className="max-w-[26ch] text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-5xl">Made for restaurants and shops</h2>
            <div className="mt-12 grid gap-6 md:grid-cols-2">
              <article data-reveal className="flex flex-col overflow-hidden rounded-2xl bg-lagoon text-white">
                <div className="p-8 md:p-10">
                  <h3 className="text-2xl font-semibold tracking-[-0.015em] md:text-3xl">Restaurants and cafés</h3>
                  <p className="mt-3 max-w-[40ch] text-lg leading-relaxed text-white/80">Waiters take orders at the table, the kitchen works from a live board, and the counter takes payment.</p>
                </div>
                <RisingPhone src="/site/restaurant-floor.webp" alt="Floor plan of tables inside and outside" className="mt-auto h-[20rem] md:h-[24rem]" />
              </article>
              <article data-reveal style={delay(100)} className="flex flex-col overflow-hidden rounded-2xl bg-band">
                <div className="p-8 md:p-10">
                  <h3 className="text-2xl font-semibold tracking-[-0.015em] md:text-3xl">Shops and dukas</h3>
                  <p className="mt-3 max-w-[40ch] text-lg leading-relaxed text-ink-soft">A fast counter with search, categories and receipts. No tables or kitchen, nothing you don&apos;t need.</p>
                </div>
                <RisingPhone src="/site/shop-counter.webp" alt="Shop counter with a product search and grocery items" className="mt-auto h-[20rem] md:h-[24rem]" />
              </article>
            </div>
          </Container>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-[4.5rem] bg-band py-20 md:py-28">
          <Container>
            <h2 data-reveal className="max-w-[20ch] text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-5xl">Everything in one system</h2>
            <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((f, i) => (
                <li key={f.title} data-reveal style={delay((i % 4) * 70)} className="rounded-2xl bg-paper p-6 ring-1 ring-ink/5 transition-transform duration-300 hover:-translate-y-1">
                  <span className="grid size-11 place-items-center rounded-full bg-lagoon/10 text-sea"><Glyph d={f.icon} /></span>
                  <h3 className="mt-5 text-lg font-semibold">{f.title}</h3>
                  <p className="mt-1.5 text-[0.95rem] leading-relaxed text-ink-soft">{f.body}</p>
                </li>
              ))}
            </ul>
          </Container>
        </section>

        {/* Demo */}
        <section id="demo" className="scroll-mt-[4.5rem] bg-brand text-ink">
          <Container className="grid items-center gap-8 py-16 md:grid-cols-[minmax(0,1fr)_auto] md:py-20">
            <div data-reveal>
              <h2 className="max-w-[26ch] text-[2rem] font-semibold leading-[1.1] tracking-[-0.02em] md:text-[2.6rem]">See DELVE running your business</h2>
              <p className="mt-3 max-w-[50ch] text-lg leading-relaxed text-ink/80">Book a demo to see orders, payments and the books working together.</p>
            </div>
            <a data-reveal href={DEMO_HREF} className={btn.ink}>Book a demo</a>
          </Container>
        </section>
      </main>

      <footer className="bg-ink text-fog">
        <Container className="grid gap-12 py-16 md:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
          <div>
            <Image src="/site/logo-light.png" alt="DELVE" width={642} height={96} className="h-6 w-auto" />
            <p className="mt-5 max-w-[34ch] leading-relaxed text-fog/70">Point of sale and books for restaurants and shops in Tanzania.</p>
          </div>
          <FooterLinks title="Platform" links={[["Waiter app", "#features"], ["Counter", "#features"], ["Kitchen board", "#features"], ["Statements", "#features"]]} />
          <FooterLinks title="Businesses" links={[["Restaurants and cafés", "#businesses"], ["Shops and dukas", "#businesses"], ["Payments", "#payments"]]} />
          <FooterLinks title="Account" links={[...(account ? [[account.label, account.href] as [string, string]] : []), ["Book a demo", DEMO_HREF]]} />
        </Container>
        <Container>
          <div className="flex flex-col gap-3 border-t border-white/10 py-8 text-sm text-fog/60 md:flex-row md:justify-between">
            <p>© {new Date().getFullYear()} DELVE</p>
            <p>DELVE receipts are not TRA fiscal (EFD/VFD) receipts.</p>
          </div>
        </Container>
      </footer>
    </div>
  );
}

function FooterLinks({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <div>
      <h2 className="text-sm font-semibold text-white">{title}</h2>
      <ul className="mt-4 space-y-3">
        {links.map(([label, href]) => <li key={label}><a href={href} className="text-fog/70 transition-colors hover:text-white">{label}</a></li>)}
      </ul>
    </div>
  );
}
