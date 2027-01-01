import type { ReactNode } from "react";
import type { ReceiptModel, ReceiptRow } from "@/lib/pos/receipt";
import { cx } from "./ui";

const Rule = () => <hr className="my-2.5 border-t border-black" />;
const Sides = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cx("flex items-baseline justify-between gap-x-3", className)}>{children}</div>;
const Row = ({ row, className }: { row: ReceiptRow; className?: string }) => (
  <Sides className={className}><span className="min-w-0 break-words">{row.label}{row.detail && <> <span className="inline-block">({row.detail})</span></>}</span><span className="whitespace-nowrap">{row.amount}</span></Sides>
);
const LARGE = "text-xl leading-7 font-semibold";

/** The receipt as the guest gets it: black on white in every theme, 80 mm wide (globals.css), the same on the screen and on paper. Android draws the same in ReceiptView.kt. */
export function ReceiptPaper({ r, className }: { r: ReceiptModel; className?: string }) {
  return (
    <article className={cx("receipt-paper", className)} aria-label={r.title}>
      <header className="text-center">
        <p className={cx(LARGE, "mb-1 break-words")}>{r.name}</p>
        {r.about.map((l) => <p key={l}>{l}</p>)}
        {r.ids.length > 0 && <p className="flex flex-wrap justify-center gap-x-3">{r.ids.map((l) => <span key={l} className="whitespace-nowrap">{l}</span>)}</p>}
      </header>
      <Rule />
      <Sides className="flex-wrap text-sm font-semibold"><span>{r.title}</span><span>{r.order}</span></Sides>
      <Sides className="flex-wrap">{r.place && <span>{r.place}</span>}<span>{r.date}</span></Sides>
      {r.people.map((l) => <p key={l} className="break-words">{l}</p>)}
      <Rule />
      <table className="w-full text-left align-top">
        <thead><tr className="text-[11px]">
          <th scope="col" className="w-px pr-3 font-normal">{r.head.qty}</th><th scope="col" className="font-normal">{r.head.item}</th><th scope="col" className="w-px pl-3 text-right font-normal">{r.head.amount}</th>
        </tr></thead>
        <tbody>{r.items.map((i, n) => (
          <tr key={n} className="align-top">
            <td className="pt-1.5 pr-3">{i.qty}</td>
            <td className="pt-1.5 [overflow-wrap:anywhere]">{i.name}{[i.unit, i.note].map((l) => l && <span key={l} className="block text-[11px]">{l}</span>)}</td>
            <td className="pt-1.5 pl-3 text-right whitespace-nowrap">{i.amount}</td>
          </tr>
        ))}</tbody>
      </table>
      <Rule />
      {r.sums.map((x) => <Row key={x.label} row={x} />)}
      <Row row={r.total} className={LARGE} />
      {r.vat && <Row row={r.vat} />}
      <Rule />
      {(r.payments.length > 0 || r.due) && <>{r.payments.map((x, n) => <Row key={n} row={x} />)}{r.due && <Row row={r.due} className={LARGE} />}<Rule /></>}
      <footer className="text-center">
        {r.paid && <p className="text-[15px] font-semibold">{r.paid}</p>}
        {r.footer.length > 0 && <p className="break-words whitespace-pre-line">{r.footer.join("\n")}</p>}
        <p className="mt-1 text-[11px]">{r.notice}</p>
      </footer>
    </article>
  );
}
