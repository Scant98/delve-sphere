"use client";
import { use } from "react";
import { receiptNo, fmtDateTime } from "@/lib/client";
import { formatTzs, METHOD_LABEL } from "@/lib/money";
import type { Payment } from "@/lib/types";
import { useApi } from "./use-api";
import { Button, ErrorState, Loading } from "./ui";

interface Receipt {
  business: { name: string; tin?: string; vrn?: string; address?: string; phone?: string; receiptFooter?: string };
  receiptNo: number; number: number; issuedAt: number; tableName?: string; staffName: string;
  lines: { name: string; qty: number; unitPrice: number; lineTotal: number }[];
  total: number; vat: number; net: number; vatRatePercent: number; payments: Payment[]; change: number;
}

const Row = ({ l, r, bold }: { l: string; r: string; bold?: boolean }) => (
  <div className={`flex justify-between gap-2 ${bold ? "font-bold" : ""}`}><span>{l}</span><span>{r}</span></div>
);
const Rule = () => <hr className="my-2 border-t border-dashed border-black" />;

export function ReceiptView({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = use(params);
  const { data: r, error, reload } = useApi<Receipt>(`/orders/${encodeURIComponent(orderId)}/receipt`);

  if (error && !r) return <div className="mx-auto max-w-md p-6"><ErrorState message={error} onRetry={reload} /></div>;
  if (!r) return <Loading label="Loading receipt…" />;

  return (
    <main className="flex min-h-dvh flex-col items-center gap-4 bg-abyss p-4 print:bg-white print:p-0">
      <div className="no-print flex w-full max-w-[80mm] gap-2">
        <Button variant="primary" className="flex-1" onClick={() => window.print()}>Print</Button>
        <Button onClick={() => window.close()}>Close</Button>
      </div>
      <article className="receipt-paper p-4 shadow-xl" aria-label={`Receipt ${receiptNo(r.receiptNo)}`}>
        <div className="text-center">
          <p className="text-sm font-bold uppercase">{r.business.name}</p>
          {r.business.address && <p>{r.business.address}</p>}
          {r.business.phone && <p>Tel {r.business.phone}</p>}
          {r.business.tin && <p>TIN {r.business.tin}</p>}
          {r.business.vrn && <p>VRN {r.business.vrn}</p>}
        </div>
        <Rule />
        <Row l="Receipt" r={receiptNo(r.receiptNo)} />
        <Row l="Order" r={`#${r.number}`} />
        <Row l="Date" r={fmtDateTime(r.issuedAt)} />
        {r.tableName && <Row l="Table" r={r.tableName} />}
        <Row l="Served by" r={r.staffName} />
        <Rule />
        {r.lines.map((l, i) => (
          <div key={i} className="mb-1">
            <p>{l.name}</p>
            <Row l={`  ${l.qty} x ${formatTzs(l.unitPrice).replace("TZS ", "")}`} r={formatTzs(l.lineTotal).replace("TZS ", "")} />
          </div>
        ))}
        <Rule />
        <Row l="Net" r={formatTzs(r.net)} />
        <Row l={`VAT ${r.vatRatePercent}% (incl.)`} r={formatTzs(r.vat)} />
        <Row l="TOTAL" r={formatTzs(r.total)} bold />
        <Rule />
        {r.payments.map((p) => <Row key={p.id} l={`${METHOD_LABEL[p.method] ?? p.method}${p.reference ? ` ${p.reference}` : ""}`} r={formatTzs(p.amount)} />)}
        {r.change > 0 && <Row l="Change" r={formatTzs(r.change)} />}
        <Rule />
        {r.business.receiptFooter && <p className="whitespace-pre-line text-center">{r.business.receiptFooter}</p>}
        <p className="mt-2 text-center text-[10px]">Internal receipt — not a TRA fiscal receipt</p>
      </article>
    </main>
  );
}
