import type { Metadata } from "next";
import { OrdersView } from "@/components/orders";

export const metadata: Metadata = { title: "Orders" };
export default function Page() {
  return <OrdersView />;
}
