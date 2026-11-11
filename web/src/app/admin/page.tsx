import type { Metadata } from "next";
import { AdminConsole } from "@/components/admin";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };
export default function Page() {
  return <AdminConsole />;
}
