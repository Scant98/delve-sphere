import type { Metadata } from "next";
import { MonthEndView } from "@/components/books/month-end";

export const metadata: Metadata = { title: "Month end" };
export default function Page() {
  return <MonthEndView />;
}
