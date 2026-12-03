import type { Metadata } from "next";
import { Checklist, DemoBand, Faq, Heading, MoreGrid, Section, Triplet, delay } from "@/components/site/blocks";
import { CodeCard, RetryTimeline } from "@/components/site/code";
import { btn, DEMO_HREF } from "@/components/site/parts";
import { SceneHero } from "@/components/site/scene-hero";
import { SubNav } from "@/components/site/subnav";
import { PLATFORM, PRODUCTS } from "@/lib/site";

// Every detail here is from SPEC.md (API, events, webhooks). Keep it that way: no SDKs, partners or limits that don't exist.
const TITLE = "Connect DELVE to the tools you already use";
const BODY = "A JSON API, a live stream of changes and signed webhooks, so your own systems hear about every order the moment it changes.";
export const metadata: Metadata = { title: { absolute: `Developers · ${TITLE} · DELVE` }, description: BODY };

const WAYS = [
  {
    title: "A JSON API", body: "Read and write orders, the menu, tables and staff over HTTPS. Requests are made as a signed-in member of staff, with the same role checks as the apps.",
    code: { title: "snapshot", lines: ["GET /api/v1/snapshot", "Authorization: Bearer …", "", "{", "  \"seq\": 1842,", "  \"business\": { … },", "  \"products\": [ … ],", "  \"orders\": [ … ]", "}"] },
  },
  {
    title: "A live event stream", body: "Every change is pushed the moment it is saved. Reconnect with the last event ID and nothing is missed; changes are kept for 7 days.",
    code: { title: "events", lines: ["GET /api/v1/events?since=1842", "", "id: 1843", "event: change", "data: {", "  \"type\": \"order.upserted\",", "  \"action\": \"paid\",", "  \"entity\": \"order\"", "}"] },
  },
  {
    title: "Signed webhooks", body: "Choose the events you care about, like a paid order, and DELVE posts each one to your URL, signed with a secret only you and DELVE know.",
    code: { title: "webhooks", lines: ["POST /api/v1/webhooks", "", "{", "  \"url\": \"https://your-system/delve\",", "  \"events\": [", "    \"order.upserted:paid\"", "  ]", "}"] },
  },
];

const VERIFY = [
  "// Check a delivery really came from DELVE",
  "const ts = req.headers[\"x-delve-timestamp\"];",
  "const sig = req.headers[\"x-delve-signature\"] ?? \"\";",
  "const expected = \"sha256=\" + createHmac(\"sha256\", secret)",
  "  .update(`${ts}.${rawBody}`).digest(\"hex\");",
  "",
  "if (sig.length !== expected.length ||",
  "    !timingSafeEqual(Buffer.from(sig), Buffer.from(expected)))",
  "  return res.status(401).end();",
];

const GOOD_TO_KNOW = [
  { icon: "M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3", title: "The books stay private", body: "Ledger, payroll and other book figures are never sent in events or webhooks." },
  { icon: "M3 7h18v10H3zM3 11h18M7 15h3", title: "Payments are recorded", body: "DELVE records each payment and its reference. It doesn't connect to M-Pesa or card networks." },
  { icon: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z", title: "Owners and managers only", body: "Only they can add webhooks, and each webhook's secret is shown once, when it is created." },
];

const FAQ: [string, string][] = [
  ["Is there an SDK?", "No. It's plain HTTPS and JSON, so any language that can make a web request can use it."],
  ["Can I get sales into a spreadsheet?", "Yes. Reports export as CSV from the back office, and the API returns orders as JSON."],
  ["What if my server is down when an event happens?", "The delivery is tried again after 5 seconds, 30 seconds, 2 minutes, 10 minutes, 1 hour and 6 hours, then marked failed. Pending deliveries survive a DELVE restart, and the last 50 deliveries of each webhook can be listed with their status."],
  ["Can a write be sent twice by mistake?", "It's safe to retry. Orders, items and payments carry IDs you create, and sending one again returns the existing record without changing anything."],
  ["Can a webhook point at a server on our office network?", "No. Webhooks must use HTTPS, and private, internal and loopback addresses are refused."],
];

export default function Developers() {
  return (
    <>
      <SceneHero scene="webhook" eyebrow={{ label: "Platform · Developers" }} title={TITLE} body={BODY}>
        <a href={DEMO_HREF} className={btn.brand}>Talk to us</a>
        <a href="#webhooks" className={btn.ghostLight}>About webhooks</a>
      </SceneHero>
      <SubNav items={[{ id: "ways", label: "Three ways in" }, { id: "webhooks", label: "Webhooks" }, { id: "limits", label: "Good to know" }, { id: "questions", label: "Questions" }]} />

      <Section id="ways" tone="ink">
        <Heading eyebrow="Three ways in" title="Use the same API the apps use" body="The phones and the back office run on this API, so anything they can see, your systems can see too, within each person's role." light />
        <ul className="mt-14 grid gap-10 lg:grid-cols-3 lg:gap-8">
          {WAYS.map((w, i) => (
            <li key={w.title} data-reveal style={delay(i * 100)} className="flex flex-col">
              <p className="font-mono text-sm text-brand-hi">0{i + 1}</p>
              <h3 className="mt-2 text-2xl font-semibold tracking-[-0.01em]">{w.title}</h3>
              <p className="mt-3 leading-relaxed text-fog/80">{w.body}</p>
              <CodeCard title={w.code.title} lines={w.code.lines} className="mt-6 lg:mt-auto" />
            </li>
          ))}
        </ul>
      </Section>

      <section id="webhooks" className="scroll-mt-32 bg-reef py-20 text-white md:py-28">
        <div className="mx-auto grid w-full max-w-[76rem] items-start gap-12 px-5 lg:grid-cols-2 lg:gap-16">
          <div>
            <Heading eyebrow="Webhooks" title="Deliveries you can check and rely on" light />
            <div data-reveal style={delay(80)}>
              <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-fog/80">Each delivery carries the event type, a timestamp and a signature: an HMAC-SHA256 of the timestamp and body, made with your webhook&apos;s secret.</p>
              <Checklist light items={["Filter by type, like order.upserted, or by action, like order.upserted:paid", "Tried again six times over about seven hours", "Pending deliveries survive a restart", "No redirects followed, five-second timeout"]} />
            </div>
          </div>
          <div className="space-y-6">
            <CodeCard title="verify.js" lines={VERIFY} head={false} />
            <RetryTimeline />
          </div>
        </div>
      </section>

      <Section id="limits">
        <Heading title="Good to know" center />
        <div className="mt-14"><Triplet items={GOOD_TO_KNOW} /></div>
      </Section>

      <Section id="questions" tone="band">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
          <Heading title="Questions developers ask" />
          <Faq items={FAQ} />
        </div>
      </Section>

      <Section id="more">
        <MoreGrid title="Explore the platform" items={[...PLATFORM.filter((p) => p.href !== "/developers"), ...PRODUCTS.slice(0, 4)]} />
      </Section>

      <DemoBand />
    </>
  );
}
