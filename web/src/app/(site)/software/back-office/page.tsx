import type { Metadata } from "next";
import { BigScreen, DemoBand, Faq, Heading, Section, SplitRows, Triplet, type Row } from "@/components/site/blocks";
import { btn, DEMO_HREF, EXTERNAL } from "@/components/site/parts";
import { SceneHero } from "@/components/site/scene-hero";
import { FeatureSteps, type Step } from "@/components/site/steps";
import { SubNav } from "@/components/site/subnav";

const TITLE = "Run the business from any browser";
const BODY = "Follow the day, keep the books, pay your staff and count your stock. Nothing to install.";
export const metadata: Metadata = { title: { absolute: "Back office and books: reports, VAT, payroll and stock · DELVE POS" }, description: BODY };

const DAY: Step[] = [
  { title: "Live", body: "Today’s sales, the floor and every open order, changing as your staff work.", img: "/site/bo-live.webp", alt: "Live dashboard", kind: "screen" },
  { title: "Orders", body: "Who took each order, how it was paid and its receipt number.", img: "/site/bo-orders.webp", alt: "Order history", kind: "screen" },
  { title: "Reports", body: "Sales by day, payment method and staff member, for up to 93 days at a time.", img: "/site/bo-reports.webp", alt: "Sales report for 30 days", kind: "screen" },
  { title: "Menu", body: "Prices, what is available today and what goes to the kitchen.", img: "/site/bo-menu.webp", alt: "Menu editor", kind: "screen" },
  { title: "Settings", body: "Your TIN, VRN, address and footer for receipts, and the payment methods you accept.", img: "/site/bo-settings.webp", alt: "Business settings with TIN, VRN and VAT rate", kind: "screen" },
];
const BOOKS = [
  { title: "Bank statement", body: "Import it as a CSV. Lines that match the books are ticked for you, and you record the rest." },
  { title: "VAT and income tax", body: "VAT for each month, ready to file with TRA, and an estimate of income tax." },
  { title: "Month end", body: "Fifteen checks, then the month closes. Only the owner can reopen it." },
  { title: "Corrections", body: "Entries are never edited or deleted. A mistake is reversed, and both stay on the record." },
];
const REST: Row[] = [
  { title: "People and pay", body: "Payroll works out PAYE, NSSF, WCF and SDL and posts them to the books.", points: ["Staff clock in and out with their PIN", "Unpaid leave comes off the pay", "Advances come back out of the next payroll"], img: "/site/bo-people.webp", alt: "People and pay with five staff", kind: "screen" },
  { title: "Stock and suppliers", body: "Receive goods with the supplier’s bill, count the shelves, and see what the stock is worth.", points: ["Each sale can use up a linked stock item", "Bills show what you owe and when it is due", "Equipment is listed and depreciated each month"], img: "/site/bo-stock.webp", alt: "Stock with quantities and values", kind: "screen" },
];
const FAQ: [string, string][] = [
  ["Do I still need an accountant?", "Yes, for your tax returns. DELVE keeps the books and works out the figures, but it does not file anything with TRA, and the income tax figure is an estimate."],
  ["Can I start in the middle of the year?", "Yes. Choose the day the books start and enter your opening balances. Sales from that day on post themselves."],
  ["Which payroll rates does DELVE use?", "PAYE bands, NSSF 10% plus 10%, WCF 0.5%, and SDL 3.5% once ten or more people are employed, as checked in November 2026. Each charge can be switched off for your business."],
  ["How is stock valued?", "At weighted average cost. A count sets the stock figure and posts the difference."],
  ["Can I get my data out?", "Yes. Orders, reports, statements and stock export to CSV, and statements have a print view."],
  ["What isn’t included yet?", "Recipe costing, budgets and customer credit sales."],
];

export default function BackOffice() {
  return (
    <>
      <SceneHero scene="live" title={TITLE} body={BODY}>
        <a href={DEMO_HREF} {...EXTERNAL} className={btn.brand}>Book a demo on WhatsApp</a>
      </SceneHero>
      <SubNav items={[{ id: "day", label: "The day" }, { id: "books", label: "Books" }, { id: "people", label: "People and stock" }, { id: "questions", label: "Questions" }]} />

      <Section id="day">
        <Heading title="Follow the day" />
        <div data-reveal className="mt-10"><FeatureSteps steps={DAY} tone="light" /></div>
      </Section>

      <BigScreen id="books" title="Books that agree with the till" body="Profit and loss, balance sheet and cash flow for any period, made from the sales themselves." img="/site/bo-statements.webp" alt="Profit and loss for November" path="statements">
        <div className="mt-20"><Triplet items={BOOKS} light /></div>
      </BigScreen>

      <Section id="people"><SplitRows rows={REST} /></Section>

      <Section id="questions" tone="band">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <Heading title="Questions about the books" />
          <Faq items={FAQ} />
        </div>
      </Section>

      <DemoBand />
    </>
  );
}
