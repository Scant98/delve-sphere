import { Suspense } from "react";
import type { Metadata } from "next";
import { ReceiptView } from "@/components/receipt";

export const metadata: Metadata = { title: "Receipt" };
export default function Page({ params }: PageProps<"/receipt/[orderId]">) {
  return (
    <Suspense fallback={<p className="p-6 text-center text-signal">Loading receipt…</p>}>
      <ReceiptView params={params} />
    </Suspense>
  );
}
