import type { Metadata } from "next";
import { TablesView } from "@/components/tables";

export const metadata: Metadata = { title: "Tables" };
export default function Page() {
  return <TablesView />;
}
