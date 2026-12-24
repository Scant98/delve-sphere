import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { OrderView } from "@/components/shop/order";
import { ApiError } from "@/server/http";
import { settings } from "@/server/store/catalog";
import { ownOrder } from "@/server/store/orders";
import { onlineReady, onlineTestMode } from "@/server/store/pesapal";
import { currentShopper } from "@/server/store/session";

type Props = { params: Promise<{ invoice: string }>; searchParams: Promise<{ paid?: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> { return { title: (await params).invoice, robots: { index: false } }; }
export default async function OrderPage({ params, searchParams }: Props) {
  const { invoice } = await params, c = await currentShopper();
  if (!c) redirect(`/hardware/account?next=/hardware/orders/${encodeURIComponent(invoice)}`);
  let order;
  try { order = ownOrder(c, invoice); } catch (e) { if (e instanceof ApiError && e.status === 404) notFound(); throw e; }
  return <div className="s-wrap s-page"><OrderView order={order} settings={{ ...settings(), alertEmail: "" }} online={onlineReady() ? (onlineTestMode() ? "test" : "live") : "off"} check={(await searchParams).paid === "check"} /></div>;
}
