import type { Metadata } from "next";
import { BannerCard, ProductSoftCard, SoftCard } from "@/components/shop/cards";
import { Carousel, StockTabs } from "@/components/shop/carousel";
import { banners, categoryCards, featured, latest, settings } from "@/server/store/catalog";
import { storeOpen } from "@/server/store/customers";

export const metadata: Metadata = {
  title: { absolute: "DELVE Hardware | Networking, security and IT equipment" },
  description: "Shop network switches, Wi-Fi, cameras, door access, cabling and IT equipment in Tanzania. Pay by invoice and track your order to the door.",
};

const Heading = ({ dark, soft }: { dark: string; soft: string }) => <h2 className="s-wrap s-heading">{dark} <span>{soft}</span></h2>;

export default function StoreHome() {
  const { whatsapp } = settings(), open = storeOpen();
  const cards = banners(), of = (section: string) => cards.filter((b) => b.section === section && (open || b.href !== "/hardware/track"));
  const picks = featured();
  return (
    <>
      <h1 className="sr-only">DELVE hardware store</h1>
      {of("new").length > 0 && <section><Heading dark="Take a look at" soft="what’s new" /><Carousel label="What’s new">{of("new").map((b) => <BannerCard key={b.id} banner={b} whatsapp={whatsapp} />)}</Carousel></section>}
      <section>
        <Heading dark="Freshly" soft="added" />
        <StockTabs tabs={[false, true].map((accessories) => ({ name: accessories ? "Cabling & IT" : "Hardware", content: latest(accessories).map((p) => <ProductSoftCard key={p.id} product={p} />) }))} />
      </section>
      <section><Heading dark="Check out" soft="every department" /><Carousel label="Departments">{categoryCards().map((c) => <SoftCard key={c.slug} href={`/hardware/c/${c.slug}`} title={c.name} body={c.blurb} more="Explore" picture={c.picture} />)}</Carousel></section>
      {of("wide").length > 0 && <section className="s-wrap s-wide-grid">{of("wide").map((b) => <BannerCard key={b.id} banner={b} whatsapp={whatsapp} />)}</section>}
      {picks.length > 0 && <section><Heading dark="Recommendations" soft="for you" /><Carousel label="Recommendations">{picks.map((p) => <ProductSoftCard key={p.id} product={p} />)}</Carousel></section>}
      {of("support").length > 0 && <section><Heading dark="Explore" soft="help and services" /><div className="s-wrap s-support-grid">{of("support").map((b) => <BannerCard key={b.id} banner={b} whatsapp={whatsapp} />)}</div></section>}
    </>
  );
}
