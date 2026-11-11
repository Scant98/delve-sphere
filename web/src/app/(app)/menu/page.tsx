import type { Metadata } from "next";
import { MenuView } from "@/components/menu";

export const metadata: Metadata = { title: "Menu" };
export default function Page() {
  return <MenuView />;
}
