import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TopicPageView } from "@/components/site/topic-page";
import { PAGES } from "../../content";

const SLUGS = ["waiter-app", "counter", "kitchen-board", "back-office", "books", "stock-and-payroll"];

export const dynamicParams = false;
export const generateStaticParams = () => SLUGS.map((slug) => ({ slug }));

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const page = PAGES[(await params).slug];
  return page ? { title: { absolute: `${page.hero.eyebrow.replace("Products · ", "")} · DELVE` }, description: page.hero.body } : {};
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  const { slug } = await params;
  const page = SLUGS.includes(slug) ? PAGES[slug] : undefined;
  if (!page) notFound();
  return <TopicPageView page={page} />;
}
