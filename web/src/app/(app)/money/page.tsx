import type { Metadata } from "next";
import { MoneyView } from "@/components/books/money";

export const metadata: Metadata = { title: "Money" };
export default function Page() {
  return <MoneyView />;
}
