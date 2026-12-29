import type { Metadata } from "next";
import { StoreAdmin } from "@/components/store-admin/console";

export const metadata: Metadata = { title: "Store admin", robots: { index: false, follow: false } };
export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  return <StoreAdmin tab={(await searchParams).tab} />;
}
