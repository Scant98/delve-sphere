import type { Metadata } from "next";
import { StatementsView } from "@/components/books/statements";

export const metadata: Metadata = { title: "Statements" };
export default function Page() {
  return <StatementsView />;
}
