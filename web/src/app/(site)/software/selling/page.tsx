import Image from "next/image";
import type { Metadata } from "next";
import { Checklist, DemoBand, Faq, Heading, Section, delay } from "@/components/site/blocks";
import { btn, DEMO_HREF, EXTERNAL, Phone } from "@/components/site/parts";
import { SceneHero } from "@/components/site/scene-hero";
import { FeatureSteps, type Step } from "@/components/site/steps";
import { SubNav } from "@/components/site/subnav";

const TITLE = "Take the order, cook it, get paid";
const BODY = "One screen each for waiters, the kitchen and the counter, on Android, iPhone, iPad or a computer.";
export const metadata: Metadata = { title: { absolute: "Selling: waiters, kitchen, counter and payments · DELVE POS" }, description: BODY };

const TABLES: Step[] = [
  { title: "See every table", body: "Free, occupied or waiting for the bill, grouped by zone. A table can hold more than one bill.", img: "/site/waiter-floor-live.webp", alt: "Waiter app floor plan with free, occupied and billing tables" },
  { title: "Add dishes and notes", body: "Write “no pili pili” on the dish and the kitchen reads it on the ticket.", img: "/site/waiter-note.webp", alt: "Order for table T3 with a note on the chips" },
  { title: "Send it to the kitchen", body: "Once sent, items are locked. Only a manager or the owner can void one.", img: "/site/waiter-cart.webp", alt: "Order ready to send to the kitchen" },
  { title: "Know when it is ready", body: "The order shows which dishes to collect.", img: "/site/waiter-ready-badge.webp", alt: "Order showing an item ready to serve" },
];
const KITCHEN = [
  { title: "New", body: "Each ticket arrives with a beep you can mute. The oldest comes first, with its waiting time.", img: "/site/kitchen-new-ticket.webp", alt: "Kitchen board with new tickets and their waiting times" },
  { title: "Preparing", body: "Start one dish or the whole ticket.", img: "/site/kitchen-preparing.webp", alt: "A ticket in the preparing column" },
  { title: "Ready", body: "The waiter’s phone shows it. Drinks and packaged goods skip the kitchen.", img: "/site/kitchen-ready.webp", alt: "A ticket marked ready" },
];
const COUNTER: Step[] = [
  { title: "Ring up a sale", body: "Search by name or pick a category, set the quantity and charge. Table bills and takeaway are paid here too.", img: "/site/counter-quick-sale.webp", alt: "Counter building a quick sale" },
  { title: "Give a discount", body: "An amount or a percentage, with a reason. It shows on the receipt and in the reports.", img: "/site/discount-dialog.webp", alt: "Discount dialog with 10% chosen and a reason" },
  { title: "Give the right change", body: "Type what the customer handed over, or tap a note.", img: "/site/pay-cash-change.webp", alt: "Cash payment showing TZS 2,500 change" },
  { title: "Share the receipt", body: "Send it from the phone in Swahili or English, or print it.", img: "/site/swahili-receipt.webp", alt: "Receipt in Swahili for a shop sale" },
  { title: "Close the day", body: "See how each order was paid and send the owner a summary of the takings.", img: "/site/day-summary.webp", alt: "Counter Today tab with a share summary button" },
];
const METHODS = ["Cash", "M-Pesa", "Tigo Pesa / Mixx by Yas", "Airtel Money", "HaloPesa", "Card"];
const OFFLINE = [
  { title: "The network drops", body: "Staff keep selling. The phone saves each order and payment and shows how many are waiting to go.", img: "/site/offline-pending.webp", alt: "Waiter app marked offline with an order waiting to sync" },
  { title: "The network returns", body: "Everything is sent by itself, in the order it happened. A payment sent twice is recorded once.", img: "/site/offline-synced.webp", alt: "Waiter app back online with everything synced" },
];
const FAQ: [string, string][] = [
  ["Can I scan barcodes?", "Not yet. Products are found by search or by category."],
  ["Does it print to a receipt printer?", "Yes. The Android app prints receipts and kitchen slips on Bluetooth receipt printers (80 or 58 mm). An iPad or iPhone cannot reach those printers, so an Android device beside the printer prints for it. A computer can also use its own printer."],
  ["Will the kitchen see an order while the waiter’s phone is offline?", "Not until that phone reconnects. Phones don’t talk to each other directly, so the order has to reach the server first."],
  ["What if two phones change the same order?", "The server’s copy wins, and each phone is brought into line when it syncs. If the server refuses a change, the phone shows it so someone can look at it."],
];

export default function Selling() {
  return (
    <>
      <SceneHero scene="counter" title={TITLE} body={BODY}>
        <a href={DEMO_HREF} {...EXTERNAL} className={btn.brand}>Book a demo on WhatsApp</a>
      </SceneHero>
      <SubNav items={[{ id: "tables", label: "Tables" }, { id: "kitchen", label: "Kitchen" }, { id: "counter", label: "Counter" }, { id: "payments", label: "Payments" }, { id: "offline", label: "Offline" }, { id: "questions", label: "Questions" }]} />

      <Section id="tables">
        <Heading title="At the table" />
        <div data-reveal className="mt-10"><FeatureSteps steps={TABLES} tone="light" /></div>
      </Section>

      <Section id="kitchen" tone="ink">
        <Heading title="In the kitchen" light />
        <ol className="mt-12 grid gap-x-8 gap-y-14 md:grid-cols-3">
          {KITCHEN.map((k, i) => (
            <li key={k.title} data-reveal style={delay(i * 120)} className="flex flex-col">
              <h3 className="text-2xl font-semibold tracking-[-0.01em]">{k.title}</h3>
              <p className="mb-8 mt-2 max-w-[34ch] leading-relaxed text-fog/85">{k.body}</p>
              <div className="relative h-[21rem] overflow-hidden rounded-2xl bg-reef md:mt-auto">
                <Image src={k.img} alt={k.alt} width={540} height={1200} sizes="(min-width: 768px) 18rem, 70vw" className="absolute inset-x-0 top-8 mx-auto h-auto w-[72%] max-w-[17rem] rounded-t-[1.6rem] ring-6 ring-ink" />
              </div>
            </li>
          ))}
        </ol>
      </Section>

      <Section id="counter">
        <Heading title="At the counter" />
        <div data-reveal className="mt-10"><FeatureSteps steps={COUNTER} tone="light" /></div>
      </Section>

      <Section id="payments" tone="band">
        <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-20">
          <div>
            <Heading title="Any way your customers pay" body="Split one bill across as many methods as you need. Switch off the ones you don’t accept." />
            <ul data-reveal style={delay(80)} className="mt-8 flex flex-wrap gap-2.5">
              {METHODS.map((m) => <li key={m} className="rounded-full bg-card px-5 py-2.5 font-semibold ring-1 ring-ink/10">{m}</li>)}
            </ul>
            <p data-reveal className="mt-8 max-w-[50ch] leading-relaxed text-ink-soft">DELVE records each payment and its reference number. The money itself moves through your own mobile money, bank or card terminal, as it does today.</p>
          </div>
          <div data-reveal style={delay(120)} className="flex items-start justify-center gap-5">
            <Phone src="/site/pay-mpesa-split.webp" alt="Pay sheet taking part of a bill by M-Pesa" className="w-[44%] max-w-[15rem]" />
            <Phone src="/site/receipt.webp" alt="Receipt for a sale paid partly by M-Pesa and partly in cash" className="mt-14 w-[44%] max-w-[15rem]" />
          </div>
        </div>
      </Section>

      <Section id="offline" tone="reef">
        <Heading title="Keeps selling when the internet drops" light />
        <div className="mt-12 grid gap-x-16 gap-y-14 lg:grid-cols-2">
          {OFFLINE.map((o, i) => (
            <div key={o.title} data-reveal style={delay(i * 120)} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-6 md:gap-8">
              <Phone src={o.img} alt={o.alt} />
              <div>
                <h3 className="text-xl font-semibold tracking-[-0.01em] md:text-2xl">{o.title}</h3>
                <p className="mt-3 leading-relaxed text-white/85 md:text-lg">{o.body}</p>
              </div>
            </div>
          ))}
        </div>
        <Checklist light items={["Works for the waiter, kitchen and counter apps", "Signing in and the back office need a connection"]} />
      </Section>

      <Section id="questions">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <Heading title="Questions about selling" />
          <Faq items={FAQ} />
        </div>
      </Section>

      <DemoBand />
    </>
  );
}
