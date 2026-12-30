import type { Metadata } from "next";
import Link from "next/link";
import { DemoBand, Faq, Heading, Section, delay } from "@/components/site/blocks";
import { btn, DEMO_HREF, EXTERNAL, Glyph, GLYPH, RisingPhone } from "@/components/site/parts";
import { SceneHero } from "@/components/site/scene-hero";
import { ScrollStory, type Chapter } from "@/components/site/story";

// Copy rule for all POS pages: every claim must be true of what is built (SPEC.md), and each fact is told on one page only.
// Overview: the order story, who it is for, who sees what, starting. Selling: apps, payments, offline. Back office: books, HR, stock.
export const metadata: Metadata = {
  title: { absolute: "DELVE POS · Point of sale for restaurants and shops in Tanzania" },
  description: "The till, the kitchen and the books in one system for restaurants and shops in Tanzania. Works offline, in Swahili and English.",
};

const ORDER: Chapter[] = [
  { scene: "kitchen", label: "The table", title: "A waiter takes the order", body: "Table T3 wants two dishes, one with a note. The waiter adds them on a phone and sends them in one tap." },
  { scene: "kitchenBoard", label: "The kitchen", title: "The kitchen board beeps", body: "The ticket appears with its note. When a cook marks it ready, the waiter’s phone shows it." },
  { scene: "pay", label: "The counter", title: "The bill is paid", body: "Part by M-Pesa, the rest in cash. The cashier sees the change to give back.", link: { href: "/software/selling", label: "More about selling" } },
  { scene: "live", label: "The owner", title: "The owner sees the sale", body: "The table closes and the day’s takings go up on the owner’s laptop, wherever they are." },
  { scene: "books", label: "The books", title: "The sale is already in the books", body: "The payment and its VAT were posted when the cashier pressed confirm. Nobody types the takings in.", link: { href: "/software/back-office", label: "More about the back office" } },
];

const BUSINESSES = [
  { title: "Restaurants and cafés", body: "Tables by zone, a waiter app, a kitchen board and a counter. Takeaway orders go through the same kitchen.", img: "/site/restaurant-floor.webp", alt: "Floor plan of tables inside and outside", href: "/software/selling#tables", label: "See it at the table", tone: "bg-lagoon text-white", soft: "text-white/85", accent: "text-white" },
  { title: "Shops and dukas", body: "Only the counter: search or tap a product, take the money, share the receipt. There are no tables or kitchen to set up.", img: "/site/shop-counter.webp", alt: "Shop counter with a product search and grocery items", href: "/software/selling#counter", label: "See it at the counter", tone: "bg-band", soft: "text-ink-soft", accent: "text-sea" },
];

const PEOPLE = [
  { who: "Owner", what: "Everything. Home opens with today’s takings, who is clocked in and what needs doing." },
  { who: "Manager", what: "The running of the day: menu, tables, staff, stock and suppliers. Can void an item already sent to the kitchen." },
  { who: "Accountant", what: "The books, payroll and VAT. Never the till." },
  { who: "Cashier", what: "The counter, payments and discounts." },
  { who: "Waiter", what: "The floor and their orders." },
  { who: "Kitchen", what: "The kitchen board." },
];

const FAQ: [string, string][] = [
  ["What do I need to start?", "A phone, tablet or computer for the waiters, the counter and the kitchen, and any computer with a browser for the back office. There is an Android app, and iPhones, iPads and computers use the web app. You need internet to sign in and to sync."],
  ["Are these TRA fiscal receipts?", "No. DELVE receipts are internal receipts and say so. VAT-registered businesses still need a TRA-approved fiscal device or service (EFD/VFD)."],
  ["Is it in Swahili?", "The selling app runs in Swahili or English, and each device has its own setting. The back office is in English for now."],
  ["Can one account cover several branches?", "Not yet. Each DELVE business is one location."],
  ["What stops someone using another person’s login?", "Everyone has their own PIN, and repeated wrong PINs lock the login for a while. When someone leaves, you switch their login off and their past orders keep their name."],
  ["Is there a record of changes?", "Yes. Every change is written to a log as it happens. Voided orders stay on the record, and one business can never see another’s data."],
];

export default function Software() {
  return (
    <>
      <SceneHero scene="system" title="Your whole business in one system" body="Orders, kitchen, payments and the books, for restaurants and shops in Tanzania.">
        <a href={DEMO_HREF} {...EXTERNAL} className={btn.brand}>Book a demo on WhatsApp</a>
        <a href="#order" className={btn.ghostLight}>Follow one order</a>
      </SceneHero>

      <Section id="order" tone="ink" className="border-t border-white/10">
        <Heading title="One order, from the table to the books" light />
        <div className="mt-10"><ScrollStory chapters={ORDER} /></div>
      </Section>

      <Section id="businesses">
        <Heading title="Set up for the way you sell" />
        <div className="mt-12 grid gap-6 md:grid-cols-2">
          {BUSINESSES.map((b, i) => (
            <Link key={b.title} href={b.href} data-reveal style={delay(i * 90)} className={`group flex flex-col overflow-hidden rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink ${b.tone}`}>
              <div className="p-8 md:p-10">
                <h3 className="text-2xl font-semibold tracking-[-0.015em] md:text-3xl">{b.title}</h3>
                <p className={`mt-3 max-w-[42ch] text-lg leading-relaxed ${b.soft}`}>{b.body}</p>
                <span className={`mt-5 inline-flex items-center gap-2 font-semibold ${b.accent}`}>{b.label}<Glyph d={GLYPH.right} className="size-4 transition-transform group-hover:translate-x-1" /></span>
              </div>
              <RisingPhone src={b.img} alt={b.alt} className="mt-auto h-[19rem] transition-transform duration-500 group-hover:-translate-y-2 md:h-[23rem]" />
            </Link>
          ))}
        </div>
      </Section>

      <Section id="people" tone="reef">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <Heading title="Everyone sees only their part" body="Each person signs in with their own PIN, so every sale has a name on it." light />
          <dl data-reveal>
            {PEOPLE.map((p) => (
              <div key={p.who} className="grid gap-1 border-t border-white/20 py-5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-8">
                <dt className="text-xl font-semibold">{p.who}</dt>
                <dd className="text-lg leading-relaxed text-white/85">{p.what}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Section>

      <Section id="questions">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <Heading title="Before you start" />
          <Faq items={FAQ} />
        </div>
      </Section>

      <DemoBand />
    </>
  );
}
