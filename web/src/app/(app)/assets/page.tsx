import type { Metadata } from "next";
import { AssetsView } from "@/components/books/assets";

export const metadata: Metadata = { title: "Assets" };
export default function Page() {
  return <AssetsView />;
}
