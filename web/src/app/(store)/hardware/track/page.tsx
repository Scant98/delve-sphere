import type { Metadata } from "next";
import { TrackForm } from "@/components/shop/order";

export const metadata: Metadata = { title: "Track an order", description: "Follow your DELVE hardware order with the invoice number and your phone number." };
export default async function TrackPage({ searchParams }: { searchParams: Promise<{ invoice?: string }> }) {
  return <div className="s-wrap s-page"><h1 className="s-title">Track <span>your order</span></h1><p className="s-sub">Use the invoice number and the phone number you gave with the order.</p><TrackForm invoice={String((await searchParams).invoice ?? "").slice(0, 30)} /></div>;
}
