import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductGrid } from "@/components/shop/product-grid";
import { CATEGORIES } from "@/lib/store";
import { byCategory, settings } from "@/server/store/catalog";
import { storeOpen } from "@/server/store/customers";

type Props = { params: Promise<{ category: string }> };
const find = async ({ params }: Props) => { const { category } = await params; return CATEGORIES.find((c) => c.slug === category); };
export async function generateMetadata(props: Props): Promise<Metadata> {
  const c = await find(props);
  return c ? { title: c.name, description: `${c.blurb}. Compare models and order from DELVE in Tanzania.` } : {};
}
export default async function CategoryPage(props: Props) {
  const c = await find(props);
  if (!c) notFound();
  return <div className="s-wrap s-page"><h1 className="sr-only">{c.name}</h1><ProductGrid key={c.slug} products={byCategory(c.slug)} open={storeOpen()} whatsapp={settings().whatsapp} /></div>;
}
