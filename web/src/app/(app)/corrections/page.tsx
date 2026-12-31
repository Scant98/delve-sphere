import type { Metadata } from "next";
import { CorrectionsView } from "@/components/corrections";

export const metadata: Metadata = { title: "Sales correction" };
export default function Page() {
  return <CorrectionsView />;
}
