import type { Metadata } from "next";
import { ClockForm } from "@/components/clock";

export const metadata: Metadata = { title: "Clock in or out" };
export default function Page() {
  return <ClockForm />;
}
