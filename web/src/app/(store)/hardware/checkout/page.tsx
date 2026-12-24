import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Checkout } from "@/components/shop/cart";
import { emailReady } from "@/server/store/email";
import { currentShopper } from "@/server/store/session";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };
export default async function CheckoutPage() {
  const customer = await currentShopper();
  if (!customer) redirect("/hardware/account?next=/hardware/checkout");
  return <div className="s-wrap s-page"><h1 className="s-title">Checkout</h1><Checkout customer={customer} byEmail={emailReady()} /></div>;
}
