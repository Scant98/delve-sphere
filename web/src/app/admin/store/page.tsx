import type { Metadata } from "next";
import { StoreAdmin } from "@/components/store-admin/console";

export const metadata: Metadata = { title: "Store admin", robots: { index: false, follow: false } };
export default function Page() { return <StoreAdmin />; }
