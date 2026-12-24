import type { Metadata } from "next";
import { BankView } from "@/components/books/bank";

export const metadata: Metadata = { title: "Bank statement" };
export default function Page() {
  return <BankView />;
}
