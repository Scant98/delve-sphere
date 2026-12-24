import type { Metadata } from "next";
import { CartView } from "@/components/shop/cart";

export const metadata: Metadata = { title: "Cart", robots: { index: false } };
export default function CartPage() { return <div className="s-wrap s-page"><h1 className="s-title">Your cart</h1><CartView /></div>; }
