"use client";
import { use } from "react";
import { receiptModel } from "@/lib/pos/receipt";
import { translator } from "@/lib/pos/text";
import type { Receipt } from "@/lib/types";
import { ReceiptPaper } from "./receipt-paper";
import { useApi } from "./use-api";
import { Button, ErrorState, Loading } from "./ui";

/** The till's receipt, made from what the server says of a paid order. English, like the rest of the back office. */
const modelOf = (r: Receipt) => receiptModel(
  { ...r.business, vatRatePercent: r.vatRatePercent, paymentMethods: [], payMethods: r.payments.map((p) => ({ id: p.method, name: p.methodName, needsRef: false, on: true })) },
  { ...r, status: "paid", items: r.lines.map((l) => ({ ...l, voided: false })), paid: r.total + r.change, updatedAt: r.issuedAt, closedAt: r.issuedAt }, r.tableName, r.staffName, translator("en"));

export function ReceiptView({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const { data: r, error, reload } = useApi<Receipt>(`/orders/${encodeURIComponent(orderId)}/receipt`);

  if (error && !r) return <div className="mx-auto max-w-md p-6"><ErrorState message={error} onRetry={reload} /></div>;
  if (!r) return <Loading label="Loading receipt…" />;

  return (
    <main className="flex min-h-dvh flex-col items-center gap-4 bg-abyss p-4 print:block print:min-h-0 print:bg-white print:p-0">
      <div className="no-print flex w-full max-w-[80mm] gap-2">
        <Button variant="primary" className="flex-1" onClick={() => window.print()}>Print</Button>
        <Button onClick={() => window.close()}>Close</Button>
      </div>
      <ReceiptPaper r={modelOf(r)} />
    </main>
  );
}
