import type { Metadata } from "next";
import { TaxView } from "@/components/books/tax";

export const metadata: Metadata = { title: "Tax" };
export default function Page() {
  return <TaxView />;
}
