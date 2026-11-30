import type { Metadata } from "next";
import { SuppliersView } from "@/components/books/suppliers";

export const metadata: Metadata = { title: "Suppliers" };
export default function Page() {
  return <SuppliersView />;
}
