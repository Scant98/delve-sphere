import type { Metadata } from "next";
import { StockView } from "@/components/books/stock";

export const metadata: Metadata = { title: "Stock" };
export default function Page() {
  return <StockView />;
}
