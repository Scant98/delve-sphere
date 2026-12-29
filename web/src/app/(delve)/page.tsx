import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { waLink } from "@/lib/store";
import { categoryCards, product, settings } from "@/server/store/catalog";
import { RestaurantTour, type Chapter } from "./restaurant-tour";

export const metadata: Metadata = {
  title: { absolute: "DELVE | Point of sale and hardware" },
  description: "Walk through a restaurant that runs on DELVE: orders at the table, the till, the kitchen board and the books, with the cameras, locks, Wi-Fi and network behind them. Buy the equipment in Tanzania.",
};
export const dynamic = "force-dynamic";   // products and pictures come from the store admin

/** "TP-Link Tapo" + "Tapo L535E" and lens codes in brackets read badly on a small card. */
const label = (brand: string, model: string) => { const m = model.replace(/\s*\(.*\)$/, ""), last = brand.split(" ").at(-1)!; return (m.startsWith(`${last} `) ? `${brand} ${m.slice(last.length + 1)}` : `${brand} ${m}`).trim(); };
const item = (id: string, what: string): Chapter["products"] => { const p = product(id); return p ? [{ id: p.id, name: label(p.brand, p.model), what, picture: p.pictures[0] ?? null }] : []; };
const chapters = (whatsapp: string): Chapter[] => [
  { id: "start", name: "Restaurant", title: "Run your business. Connect your space.", text: "Point of sale for restaurants and shops. Cameras, locks, Wi-Fi and IT equipment for the building around them.", products: [], links: [{ href: "/software", label: "Explore DELVE POS" }, { href: "/hardware", label: "Shop hardware" }] },
  { id: "security", name: "Front door", title: "See who is at the door", text: "A camera watches the entrance by day and by night. The lock opens with a fingerprint, a code or your phone.",
    products: [...item("hikvision-ds-2cd3141g2-liuf-2-8mm-o-std-381", "Dome camera"), ...item("zkteco-ml300-484", "Fingerprint lock")], links: [{ href: "/hardware/c/cameras", label: "Shop cameras" }, { href: "/hardware/c/access", label: "Locks and alarms" }] },
  { id: "dining", name: "Dining room", title: "Take the order at the table", text: "The waiter app sends each order straight to the kitchen. An access point on the ceiling keeps staff phones and guests online.",
    products: [...item("huawei-ap371-213", "Ceiling access point"), ...item("tp-link-deco-x10-3-pack-260", "Mesh Wi-Fi, three units")], links: [{ href: "/software/selling#tables", label: "See the waiter app" }, { href: "/hardware/c/wifi", label: "Shop Wi-Fi" }] },
  { id: "counter", name: "Counter", title: "Get paid at the counter", text: "Record cash, mobile money or card, and share the receipt. The till keeps selling when the internet drops.",
    products: [...item("zkteco-zkp8012-111", "Receipt printer for the back office"), ...item("tp-link-tapo-tapo-l535e-353", "Smart bulb, for the lights above")], links: [{ href: "/software/selling#counter", label: "See the counter app" }, { href: "/hardware/c/it-pos", label: "Shop equipment" }] },
  { id: "kitchen", name: "Kitchen", title: "Every order on one screen", text: "New tickets appear on the kitchen board with the oldest first. When a dish is ready, the waiter is told.",
    products: [], links: [{ href: "/software/selling#kitchen", label: "See the kitchen board" }] },
  { id: "office", name: "Office", title: "The whole business from one desk", text: "Sales post themselves to the books. Next to the desk, one cabinet powers the cameras and Wi-Fi and keeps the footage.",
    products: [...item("sg3428mp", "28-port PoE switch"), ...item("hikvision-ds-7732nxi-k4-16p-403", "Video recorder")], links: [{ href: "/software/back-office", label: "See the back office" }, { href: "/hardware/c/switching", label: "Shop switches" }] },
  { id: "together", name: "Everything", title: "One restaurant, one network", text: "Start with the till or do the whole building. Shops, offices and homes use the same equipment. Tell us what you have in mind and we help you choose.", products: [], links: [{ href: "/hardware", label: "Browse the store" }, { href: waLink(whatsapp, "Hello, I would like advice on DELVE POS and equipment for my building."), label: "Ask on WhatsApp" }] },
];
const APPS = [
  { href: "/software/selling#counter", name: "Counter", text: "Ring up a sale, take cash or mobile money, share the receipt." }, { href: "/software/selling#tables", name: "Waiter app", text: "Take the order at the table and send it to the kitchen." },
  { href: "/software/selling#kitchen", name: "Kitchen board", text: "Every ticket on one screen, oldest first." }, { href: "/software/back-office#books", name: "Books", text: "Sales post themselves, so the statements are always current." },
];

export default function DelveHome() {
  return (
    <>
      <RestaurantTour chapters={chapters(settings().whatsapp)} />
      <section className="home-soft"><div className="delve-wrap home-software">
        <div>
          <h2>Software for the counter, the kitchen and the books</h2>
          <ul>{APPS.map((a) => <li key={a.href}><Link href={a.href}><strong>{a.name}</strong><span>{a.text}</span></Link></li>)}</ul>
          <Link href="/software" className="delve-button">See everything DELVE POS does</Link>
        </div>
        <div className="home-screens">
          <Image src="/site/bo-shop.webp" alt="Back office report for a shop: a week of sales, day by day" width={2240} height={1400} quality={90} sizes="(max-width: 900px) 90vw, 55vw" />
          <Image src="/site/pos-shop.webp" alt="The counter app on a phone with a sale in progress" width={1080} height={2400} quality={90} sizes="(max-width: 900px) 34vw, 17vw" />
        </div>
      </div></section>
      <section className="delve-wrap home-hardware">
        <div className="home-row"><h2>Hardware, by department</h2><Link href="/hardware" className="delve-button">Open the store</Link></div>
        <ul>{categoryCards().map((c) => <li key={c.slug}><Link href={`/hardware/c/${c.slug}`}><span className="home-photo">{c.picture && <Image src={c.picture.url} alt="" width={c.picture.width} height={c.picture.height} unoptimized />}</span><strong>{c.name}</strong><span>{c.blurb}</span></Link></li>)}</ul>
      </section>
      <section className="delve-company"><div className="delve-wrap delve-company-inner">
        <h2>Built by Smartbricks Engineering</h2>
        <div><p>DELVE is a trademark of Smartbricks Engineering. Under one brand it brings together point-of-sale software and equipment for networking, security and IT.</p><a className="delve-button" href="https://www.smartbricks.co.tz/">Visit Smartbricks Engineering <span aria-hidden="true">↗</span></a></div>
      </div></section>
    </>
  );
}
