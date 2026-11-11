import type { Metadata } from "next";
import { KitchenView } from "@/components/kitchen";

export const metadata: Metadata = { title: "Kitchen" };
export default function Page() {
  return <KitchenView />;
}
