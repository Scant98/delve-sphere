import type { Metadata } from "next";
import Link from "next/link";
import { ProductGrid } from "@/components/shop/product-grid";
import { search, settings } from "@/server/store/catalog";
import { storeOpen } from "@/server/store/customers";

export const metadata: Metadata = { title: "Search", robots: { index: false } };
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const raw = (await searchParams).q, q = (Array.isArray(raw) ? raw[0] : raw ?? "").trim().slice(0, 100), found = search(q);
  return (
    <div className="s-wrap s-page">
      <h1 className="s-title">{q ? <>Results for <span>{q}</span></> : "Search the store"}</h1>
      {found.length ? <ProductGrid key={q} products={found} open={storeOpen()} whatsapp={settings().whatsapp} filters={found.length > 8} />
        : <p className="s-empty">{q ? "Nothing matches. Try a shorter word or a model number." : "Use the search button at the top of the page."} <Link className="s-link" href="/hardware">See all departments</Link></p>}
    </div>
  );
}
