import Image from "next/image";
import Link from "next/link";
import localFont from "next/font/local";
import type { Metadata, Viewport } from "next";
import { StoreHeader } from "@/components/shop/chrome";
import { CATEGORIES, waLink } from "@/lib/store";
import { settings } from "@/server/store/catalog";
import { storeOpen } from "@/server/store/customers";
import "./store.css";

// Prices, stock and orders are read from the database on every visit.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { default: "DELVE Hardware", template: "%s | DELVE Hardware" } };
export const viewport: Viewport = { themeColor: "#ffffff" };

const figtree = localFont({ src: "../../(site)/fonts/figtree-latin-wght-normal.woff2", weight: "300 900", display: "swap" });

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  const open = storeOpen(), s = settings();
  return (
    <div className={`s-shop ${figtree.className}`}>
      <a className="s-skip" href="#main">Skip to content</a>
      <StoreHeader open={open} />
      <main id="main">{children}</main>
      <footer className="s-footer">
        <div className="s-wrap">
          <div className="s-footer-grid">
            <nav aria-label="Shop"><h2>Shop</h2>{CATEGORIES.map((c) => <Link key={c.slug} href={`/hardware/c/${c.slug}`}>{c.name}</Link>)}</nav>
            {open && <nav aria-label="Your orders"><h2>Your orders</h2><Link href="/hardware/track">Track an order</Link><Link href="/hardware/account">Your account</Link><Link href="/hardware/cart">Cart</Link></nav>}
            <nav aria-label="DELVE"><h2>DELVE</h2><Link href="/">DELVE home</Link><Link href="/software">POS software</Link><a href="https://www.smartbricks.co.tz/">Smartbricks Engineering</a></nav>
            <div><h2>Talk to us</h2><p>Ask about a product, a project or an order.</p><a className="s-btn" href={waLink(s.whatsapp, "Hello, I have a question about the DELVE hardware store.")} target="_blank" rel="noopener">WhatsApp us</a></div>
          </div>
          <div className="s-legal"><Image src="/site/logo-ink.png" width={642} height={96} alt="" /><p>DELVE is a trademark of Smartbricks Engineering.</p></div>
        </div>
      </footer>
    </div>
  );
}
