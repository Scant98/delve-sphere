import type { Metadata } from "next";
import { BigScreen, DemoBand, Faq, Heading, Marquee, MoreGrid, Section, Triplet } from "@/components/site/blocks";
import { btn, DEMO_HREF } from "@/components/site/parts";
import { SceneHero } from "@/components/site/scene-hero";
import { ScrollStory, type Chapter } from "@/components/site/story";
import { SubNav } from "@/components/site/subnav";
import { PLATFORM, PRODUCTS } from "@/lib/site";

const TITLE = "One order, from the table to the books";
const BODY = "Follow a single order through DELVE: taken at the table, cooked from the kitchen board, paid at the counter, and in the owner's books before the guests have left.";
export const metadata: Metadata = { title: { absolute: `How DELVE works · ${TITLE}` }, description: BODY };

const CHAPTERS: Chapter[] = [
  { scene: "kitchen", label: "The table", title: "A waiter takes the order", body: "Table T3 orders two dishes, one with a note. The waiter builds the order on their phone and sends it in one tap.", points: ["Notes go with each dish", "Drinks that need no cooking skip the kitchen"] },
  { scene: "kitchenBoard", label: "The kitchen", title: "The kitchen board beeps", body: "The ticket lands on the kitchen board straight away. Cooks move it from new to preparing to ready, and the waiter's phone shows the moment it's done." },
  { scene: "pay", label: "The counter", title: "The bill is paid, any way", body: "The table asks for the bill. The cashier takes part by M-Pesa with its reference and the rest in cash, and the change is worked out." },
  { scene: "live", label: "The owner", title: "The owner sees it live", body: "From a laptop anywhere, the back office shows the table close and the day's takings go up, without a refresh." },
  { scene: "books", label: "The books", title: "The books post themselves", body: "The payment is posted to the ledger in the same step it is recorded, with VAT split out. The statements always agree with the till." },
  { scene: "offline", label: "If the internet drops", title: "Nothing stops for the network", body: "If the connection goes mid-service, the phones keep working and save each change. When it comes back, everything syncs by itself, once." },
];

const TICKER = [
  ["Works offline", "Swahili and English", "Cash", "M-Pesa", "Tigo Pesa / Mixx by Yas", "Airtel Money", "HaloPesa", "Card", "Split bills", "Change worked out", "Receipts shared from the phone", "Floor plan by zone"],
  ["Kitchen board with a beep", "A PIN for every person", "Voids need a manager", "VAT worked out", "Supplier bills", "Stock at average cost", "Payroll with PAYE, NSSF, WCF and SDL", "Month-end checks", "Signed webhooks", "Live on every screen"],
];

const NEEDS = [
  { icon: "M7 3h10v18H7zM11 18h2", title: "Android phones or tablets", body: "For waiters, the counter and the kitchen. Each person signs in with their own PIN." },
  { icon: "M4 5h16v11H4zM2 19h20", title: "A laptop or computer", body: "The back office runs in a web browser, for owners and managers." },
  { icon: "M2 8.8a15 15 0 0 1 20 0M5 12.9a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0M12 20h.01", title: "An internet connection", body: "Needed to sync and for the back office. The phones carry on through outages." },
];

const FAQ: [string, string][] = [
  ["Do I need a till or special printer?", "No. DELVE runs on Android phones and tablets, and the back office on any computer with a browser. Receipts can be shared from the phone or printed from the back office."],
  ["Does it work for a shop without tables or a kitchen?", "Yes. A shop uses the counter only: search or tap products, take payment and share the receipt. There are no tables or kitchen to set up."],
  ["Are the receipts TRA fiscal receipts?", "No. DELVE receipts are internal receipts, not TRA fiscal (EFD/VFD) receipts."],
  ["Does DELVE move the money?", "No. DELVE records each payment and its reference, such as the M-Pesa transaction code. The money itself moves through your mobile money or card provider as usual."],
];

export default function HowItWorks() {
  return (
    <>
      <SceneHero scene="system" eyebrow={{ label: "Platform · How it works" }} title={TITLE} body={BODY}>
        <a href={DEMO_HREF} className={btn.brand}>Book a demo</a>
        <a href="#story" className={btn.ghostLight}>Follow the order</a>
      </SceneHero>
      <SubNav items={[{ id: "story", label: "One order" }, { id: "included", label: "What's included" }, { id: "start", label: "What you need" }, { id: "questions", label: "Questions" }]} />

      <Section id="story" tone="ink">
        <Heading eyebrow="One order" title="Six moments, one system" body="Scroll to follow table T3's order. Every screen it touches is a real DELVE screen." light />
        <div className="mt-10 lg:mt-6"><ScrollStory chapters={CHAPTERS} /></div>
      </Section>

      <section id="included" className="scroll-mt-32 overflow-hidden bg-reef py-20 text-white md:py-24">
        <div className="mx-auto w-full max-w-[76rem] px-5"><Heading eyebrow="What's included" title="Everything in the box" body="One system covers the floor, the counter, the kitchen and the books." light /></div>
        <div data-reveal className="mt-12"><Marquee rows={TICKER} light /></div>
      </section>

      <BigScreen eyebrow="Back office" title="Where it all comes together" body="Orders, takings, menu, staff, stock and the books, in one place for owners and managers." img="/site/bo-live.webp" alt="Live back office with today's sales, the floor and open orders" path="live" tone="band" />

      <Section id="start">
        <Heading title="What you need to start" center />
        <div className="mt-14"><Triplet items={NEEDS} /></div>
      </Section>

      <Section id="questions" tone="band">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <Heading title="Questions owners ask" />
          <Faq items={FAQ} />
        </div>
      </Section>

      <Section id="more">
        <MoreGrid title="Look closer" items={[...PLATFORM.filter((p) => p.href !== "/how-it-works"), ...PRODUCTS.slice(0, 4)]} />
      </Section>

      <DemoBand />
    </>
  );
}
