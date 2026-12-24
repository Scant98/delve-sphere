import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductSoftCard } from "@/components/shop/cards";
import { Carousel } from "@/components/shop/carousel";
import { Icon } from "@/components/shop/icons";
import { Specs } from "@/components/shop/product-grid";
import { BuyBox, Gallery } from "@/components/shop/product-view";
import { categoryName, specsOf, summaryOf, waLink } from "@/lib/store";
import { byCategory, product, settings } from "@/server/store/catalog";
import { storeOpen } from "@/server/store/customers";

type Props = { params: Promise<{ product: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = product((await params).product);
  return p ? { title: `${p.brand} ${p.model}`.trim(), description: summaryOf(p.description).slice(0, 160) } : {};
}
export default async function ProductPage({ params }: Props) {
  const p = product((await params).product);
  if (!p) notFound();
  const same = byCategory(p.category), family = same.filter((x) => x.brand === p.brand), at = family.findIndex((x) => x.id === p.id);
  const near = family.slice(Math.max(0, at - 5), Math.max(0, at - 5) + 11), others = family.filter((x) => x.id !== p.id && x.pictures.length).slice(0, 10);
  const { rows, text } = specsOf(p), name = `${p.brand} ${p.model}`.trim(), open = storeOpen(), s = settings();
  return (
    <>
      <div className="s-wrap s-page">
        <nav className="s-siblings" aria-label="Similar models">
          <Link href={`/hardware/c/${p.category}`}>{categoryName(p.category)}</Link><Icon name="right" size={16} />
          <div>{near.map((x) => <Link key={x.id} href={`/hardware/p/${x.id}`} aria-current={x.id === p.id ? "page" : undefined}>{x.model}</Link>)}</div>
        </nav>
        <div className="s-detail">
          <Gallery key={p.id} pictures={p.pictures} name={name} />
          <div className="s-info">
            <h1>{p.model}</h1>
            <p className="s-sub">{p.brand || categoryName(p.category)}</p>
            <hr />
            <p className="s-lead">{summaryOf(p.description)}</p>
            <Specs product={p} />
            {p.availability === "in" && p.stockLeft! <= 5 && <p className="s-note">Only {p.stockLeft} left.</p>}
            <BuyBox key={p.id} product={p} open={open} whatsappHref={waLink(s.whatsapp, `Hello, what is the price of ${name}?`)} />
            {open && (p.price === null || p.availability === "ask") && <p className="s-note">{p.price === null ? "Order it without paying. We confirm the price and stock, then send you the invoice." : "We check the stock and confirm your order before you pay."}</p>}
            {p.price !== null && s.vatPercent > 0 && <p className="s-note">Price includes {s.vatPercent}% VAT.</p>}
          </div>
        </div>
      </div>
      {(rows.length > 0 || text.length > 0) && (
        <section className="s-wrap s-technical">
          <h2>Technical details</h2>
          {rows.length > 0 && <dl>{rows.map(([k, v], i) => <div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
          {text.map((t, i) => <p key={i}>{t}</p>)}
        </section>
      )}
      {others.length > 0 && <section><h2 className="s-wrap s-heading">More from <span>{p.brand || categoryName(p.category)}</span></h2><Carousel label="Similar products">{others.map((x) => <ProductSoftCard key={x.id} product={x} />)}</Carousel></section>}
    </>
  );
}
