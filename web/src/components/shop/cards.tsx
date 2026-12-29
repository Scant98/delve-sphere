import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { DEFAULT_WHATSAPP, summaryOf, tzs, waLink, type Banner, type Picture, type Product } from "@/lib/store";
import { Icon } from "./icons";

/** Never enlarges a small catalogue picture beyond its real size. */
export function ProductPicture({ picture, alt, lazy = true }: { picture?: Picture | null; alt: string; lazy?: boolean }) {
  if (!picture) return <span className="s-nophoto">Picture coming soon</span>;
  return <Image src={picture.url} alt={alt} width={picture.width} height={picture.height} unoptimized loading={lazy ? "lazy" : "eager"} style={{ maxWidth: `min(100%, ${picture.width}px)`, maxHeight: `min(100%, ${picture.height}px)` }} />;
}
export const Price = ({ product: p }: { product: Pick<Product, "price"> }) => <span className="s-price">{p.price === null ? "Price on request" : tzs(p.price)}</span>;
const More = ({ children }: { children: string }) => <span className="s-more">{children}<Icon name="right" size={18} /></span>;

export function SoftCard({ href, title, body, more, picture, tag }: { href: string; title: string; body?: string; more: string; picture?: Picture | null; tag?: string }) {
  return (
    <Link href={href} className="s-card s-soft">
      <div className="s-card-copy">{tag && <span className="s-tag-green">{tag}</span>}<h3>{title}</h3>{body && <p>{body}</p>}<More>{more}</More></div>
      <div className="s-card-photo"><ProductPicture picture={picture} alt="" /></div>
    </Link>
  );
}
export const ProductSoftCard = ({ product: p }: { product: Product }) => <SoftCard href={`/hardware/p/${p.id}`} title={p.model} tag={p.brand || undefined} body={summaryOf(p.description)} more="Learn More" picture={p.pictures[0]} />;

/** Dark cards from the admin's "Home page" tab. An uploaded picture fills the card; a product picture sits on a soft light. */
export function BannerCard({ banner: b, whatsapp }: { banner: Banner; whatsapp: string }) {
  const chat = b.href === "whatsapp", own = b.picture?.own;
  const inside = (
    <>
      {b.picture && <span className={own ? "s-fill" : "s-lit"}><Image src={b.picture.url} alt="" width={b.picture.width} height={b.picture.height} unoptimized /></span>}
      <span className="s-dark-copy">
        {b.tag && <span className="s-tag">{b.tag}</span>}
        <strong>{b.title}</strong>
        {b.body && <span className="s-dark-body">{b.body}</span>}
        {b.cta && <span className="s-btn s-btn-small">{b.cta}</span>}
      </span>
    </>
  );
  const props = { className: `s-card s-dark s-${b.section}${own ? " s-own" : ""}`, style: { "--shift": b.position % 3 } as CSSProperties };
  if (chat) return <a {...props} href={waLink(whatsapp || DEFAULT_WHATSAPP, "Hello, I need help choosing hardware from the DELVE store.")} target="_blank" rel="noopener">{inside}</a>;
  return b.href.startsWith("/") ? <Link {...props} href={b.href}>{inside}</Link> : <a {...props} href={b.href}>{inside}</a>;
}
