import type { Metadata } from "next";
import { BusinessPage } from "@/components/admin/business";
import { Businesses } from "@/components/admin/businesses";
import { AdminFrame } from "@/components/admin/frame";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ business?: string | string[] }> }) {
  const { business } = await searchParams;
  return <AdminFrame active="businesses">{typeof business === "string" ? <BusinessPage key={business} id={encodeURIComponent(business)} /> : <Businesses />}</AdminFrame>;
}
