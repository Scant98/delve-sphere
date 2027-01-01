"use client";
// One description of each statement (a Sheet), used by the screen, the printer and the CSV so they cannot disagree.
import Link from "next/link";
import { downloadCsv } from "@/lib/client";
import type { Business } from "@/lib/types";
import type { PpeRow, StatementGroup, Statements, StatementsResponse } from "@/lib/books";
import { cx, Empty } from "../ui";
import { fmtDay, fmtMonth, num } from "./bits";

export const SHEETS = [["income", "Profit & loss"], ["balance", "Balance sheet"], ["cash", "Cash flow"], ["equity", "Changes in equity"], ["trial", "Trial balance"], ["ppe", "Property & equipment"]] as const;
export type SheetKey = (typeof SHEETS)[number][0];
export interface SheetRow { kind: "section" | "head" | "account" | "line" | "sub" | "total"; label: string; code?: string; cells?: number[]; note?: string }
export interface Sheet { key: SheetKey; title: string; period: string; cols: string[]; rows: SheetRow[]; empty?: string }
type Range = { from: string; to: string };

const lastDay = (m: string) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0)).toISOString().slice(0, 10);
/** "November 2026", "November 2026 to date", "1 Oct 2026 to 31 Dec 2026". `today` cuts off what has not happened. */
export function rangeLabel({ from, to }: Range, today: string) {
  const m = from.slice(0, 7);
  if (from === `${m}-01` && to === lastDay(m)) return fmtMonth(m) + (to > today ? " to date" : "");
  const end = to > today ? today : to;
  return from === end ? fmtDay(from) : `${fmtDay(from)} to ${fmtDay(end)}`;
}

export function buildSheet(key: SheetKey, r: StatementsResponse, today: string): Sheet {
  const { current: c, prior: p } = r;
  const at = ({ to }: Range) => fmtDay(to > today ? today : to);
  const flow = key !== "balance" && key !== "trial";
  const sheet = (title: string, rows: SheetRow[], cols?: string[], empty?: string): Sheet => ({
    key, title, rows, empty,
    period: flow ? `For ${rangeLabel(r.range, today)}` : `At ${at(r.range)}`,
    cols: cols ?? [flow ? rangeLabel(r.range, today) : at(r.range), ...(p && r.compare ? [flow ? rangeLabel(r.compare, today) : at(r.compare), "Change"] : [])],
  });
  const two = (pick: (s: Statements) => number) => (p ? [pick(c), pick(p), pick(c) - pick(p)] : [pick(c)]);
  const row = (kind: SheetRow["kind"], label: string, pick: (s: Statements) => number, note?: string): SheetRow => ({ kind, label, cells: two(pick), note });
  const head = (kind: "section" | "head", label: string): SheetRow => ({ kind, label });
  const outOf = (pick: (s: Statements) => number) => (two(pick).some((n) => n !== 0) ? [row("sub", "Out by (should be nothing)", pick)] : []);
  /** A statement line with its accounts. An account used only in the other period still has a row. */
  const group = (pick: (s: Statements) => StatementGroup, always = false): SheetRow[] => {
    const g = pick(c);
    const rows = new Map([...(p ? pick(p).rows : []), ...g.rows].map((x) => [x.code, x.name]));
    if (rows.size === 0) return always ? [row("line", g.label, (s) => pick(s).total)] : [];
    return [
      head("head", g.label),
      ...[...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([code, name]): SheetRow => ({ kind: "account", code, label: name, cells: two((s) => pick(s).rows.find((x) => x.code === code)?.value ?? 0) })),
      row("sub", `Total ${g.label.toLowerCase()}`, (s) => pick(s).total),
    ];
  };
  const pct = (n: number | null) => (n === null ? undefined : `${n}% of revenue`);

  switch (key) {
    case "income":
      return sheet("Profit and loss", [
        ...group((s) => s.income.revenue, true),
        ...group((s) => s.income.costOfSales, true),
        row("sub", "Gross profit", (s) => s.income.grossProfit, pct(c.ratios.grossMargin)),
        ...group((s) => s.income.otherIncome),
        ...c.income.expenses.flatMap((_, i) => group((s) => s.income.expenses[i])),
        row("sub", "Total expenses", (s) => s.income.totalExpenses),
        row("sub", "Profit before tax", (s) => s.income.profitBeforeTax),
        ...group((s) => s.income.tax, true),
        row("total", c.income.netProfit < 0 ? "Loss for the period" : "Profit for the period", (s) => s.income.netProfit, pct(c.ratios.netMargin)),
      ]);
    case "balance":
      return sheet("Balance sheet", [
        head("section", "Assets: what the business owns"),
        ...group((s) => s.balance.nonCurrentAssets, true),
        ...c.balance.currentAssets.flatMap((_, i) => group((s) => s.balance.currentAssets[i])),
        row("sub", "Total current assets", (s) => s.balance.totalCurrentAssets),
        row("total", "Total assets", (s) => s.balance.totalAssets),
        head("section", "Liabilities: what the business owes"),
        ...group((s) => s.balance.currentLiabilities, true),
        ...group((s) => s.balance.nonCurrentLiabilities),
        row("sub", "Total liabilities", (s) => s.balance.totalLiabilities),
        head("section", "Equity: the owner's share"),
        ...group((s) => s.balance.capital, true),
        row("line", "Profit kept from earlier years", (s) => s.balance.retainedEarlier),
        row("line", c.balance.profitThisYear < 0 ? "Loss this financial year" : "Profit this financial year", (s) => s.balance.profitThisYear),
        ...group((s) => s.balance.drawings),
        row("sub", "Total equity", (s) => s.balance.totalEquity),
        row("total", "Total liabilities and equity", (s) => s.balance.totalLiabilities + s.balance.totalEquity),
        ...outOf((s) => s.balance.difference),
      ]);
    case "cash":
      return sheet("Cash flow", [
        head("section", "From trading"),
        row("line", "Profit before tax", (s) => s.cash.profitBeforeTax),
        row("line", "Depreciation added back (no cash moved)", (s) => s.cash.depreciation),
        row("line", "Gain on selling equipment taken out", (s) => 0 - s.cash.disposalGain),
        row("line", "Change in stock", (s) => s.cash.stockChange),
        row("line", "Change in money owed to the business", (s) => s.cash.receivablesChange),
        row("line", "Change in what the business owes", (s) => s.cash.payablesChange),
        row("line", "Income tax paid", (s) => s.cash.taxPaid),
        row("sub", "Cash from trading", (s) => s.cash.operating),
        head("section", "Equipment"),
        row("line", "Equipment bought", (s) => s.cash.assetsBought),
        row("line", "Received for equipment sold", (s) => s.cash.assetsSold),
        row("sub", "Cash from equipment", (s) => s.cash.investing),
        head("section", "Owner and loans"),
        row("line", "Capital put in", (s) => s.cash.capital),
        row("line", "Owner withdrawals", (s) => s.cash.drawings),
        row("line", "Loans received less repaid", (s) => s.cash.loans),
        row("sub", "Cash from owner and loans", (s) => s.cash.financing),
        row("sub", "Change in cash", (s) => s.cash.net),
        row("line", "Cash at the start", (s) => s.cash.opening),
        row("total", "Cash at the end", (s) => s.cash.closing),
        ...outOf((s) => s.cash.difference),
      ]);
    case "equity":
      return sheet("Changes in equity", [
        row("line", "Owner's share at the start", (s) => s.equity.opening),
        row("line", "Capital put in", (s) => s.equity.capital),
        row("line", "Brought forward balances", (s) => s.equity.broughtForward),
        row("line", c.equity.profit < 0 ? "Loss for the period" : "Profit for the period", (s) => s.equity.profit),
        row("line", "Owner withdrawals", (s) => s.equity.drawings),
        row("total", "Owner's share at the end", (s) => s.equity.closing),
        ...outOf((s) => s.equity.difference),
      ]);
    case "trial":
      return sheet("Trial balance", c.trial.rows.length === 0 ? [] : [
        ...c.trial.rows.map((x): SheetRow => ({ kind: "account", code: x.code, label: x.name, cells: [x.debit, x.credit] })),
        { kind: "total", label: "Total", cells: [c.trial.debit, c.trial.credit] },
      ], ["Debit", "Credit"], "Nothing has been posted yet.");
    case "ppe": {
      const all = [...c.ppe.rows, c.ppe.total];
      const line = (kind: SheetRow["kind"], label: string, f: keyof Omit<PpeRow, "code" | "name">, sign = 1): SheetRow => ({ kind, label, cells: all.map((x) => 0 + sign * x[f]) });
      return sheet("Property and equipment", c.ppe.rows.length === 0 ? [] : [
        head("section", "Cost"),
        line("line", "At the start", "costOpening"), line("line", "Bought", "additions"), line("line", "Sold or written off", "disposals", -1), line("sub", "At the end", "costClosing"),
        head("section", "Depreciation to date"),
        line("line", "At the start", "depOpening"), line("line", "Charge for the period", "charge"), line("line", "On items sold or written off", "depRemoved", -1), line("sub", "At the end", "depClosing"),
        line("total", "Net book value", "netBookValue"),
      ], [...c.ppe.rows.map((x) => x.name), "Total"], "No property or equipment in this period.");
    }
  }
}

/** Every reason the figures would not be trustworthy; empty when all is well. */
export function faults(r: StatementsResponse): string[] {
  return [r.current, r.prior].flatMap((s) => (s ? ([
    ["Balance sheet", s.balance.difference], ["Cash flow", s.cash.difference], ["Changes in equity", s.equity.difference], ["Trial balance", s.trial.debit - s.trial.credit],
  ] as const).filter(([, n]) => n !== 0).map(([name, n]) => `${name}, ${fmtDay(s.from)} to ${fmtDay(s.to)}: out by TZS ${num(n)}`) : []));
}

export function exportSheets(sheets: Sheet[], b: Business | null, filename: string) {
  downloadCsv(filename, [
    [b?.name, b?.tin ? `TIN ${b.tin}` : "", b?.vrn ? `VRN ${b.vrn}` : ""], ["Amounts in TZS"],
    ...sheets.flatMap((s) => [[], [s.title, s.period], ["Code", "", ...s.cols], ...s.rows.map((x) => [x.code ?? "", x.label, ...(x.cells ?? [])])]),
  ]);
}

export function SheetView({ sheet: s, business: b, provisional, range }: { sheet: Sheet; business: Business | null; provisional: boolean; range: Range }) {
  const heading = `sheet-${s.key}`;
  const multi = s.cols.length > 1;
  return (
    <article aria-labelledby={heading} className={cx("statement card p-4 sm:p-6", s.key !== "ppe" && "max-w-4xl")}>
      <header className="mb-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-2 print:border-b print:border-mist print:pb-3">
        <div>
          <p className="text-sm text-signal">{b?.name}</p>
          <h2 id={heading} className="text-2xl font-medium tracking-tight print:text-xl print:font-semibold">{s.title}</h2>
          <p className="text-sm text-signal">{s.period}</p>
        </div>
        <div className="text-xs text-signal sm:text-right">
          {(b?.tin || b?.vrn) && <p>{[b.tin && `TIN ${b.tin}`, b.vrn && `VRN ${b.vrn}`].filter(Boolean).join(" · ")}</p>}
          <p>Amounts in TZS{provisional ? " · provisional, month not closed" : ""}</p>
        </div>
      </header>
      {s.rows.length === 0 ? <Empty>{s.empty}</Empty> : (
        <div className="overflow-x-auto" role="region" aria-label={`${s.title} table`} tabIndex={0}>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line align-bottom text-xs font-medium text-signal">
                <th scope="col" className="py-2 text-left font-medium"><span className="sr-only">Line</span></th>
                {s.cols.map((c, i) => <th key={c + i} scope="col" className={cx("min-w-24 py-2 pl-4 text-right font-medium", i === 0 && "text-mist")}>{c}</th>)}
              </tr>
            </thead>
            <tbody>{s.rows.map((r, i) => <Row key={i} r={r} cols={s.cols.length} multi={multi && s.key !== "trial" && s.key !== "ppe"} range={range} />)}</tbody>
          </table>
        </div>
      )}
    </article>
  );
}

function Row({ r, cols, multi, range }: { r: SheetRow; cols: number; multi: boolean; range: Range }) {
  if (!r.cells) return (
    <tr><th scope="colgroup" colSpan={cols + 1} className={cx("text-left font-semibold", r.kind === "section" ? "pb-1 pt-6" : "pb-1 pt-4 text-signal")}>{r.label}</th></tr>
  );
  const strong = r.kind === "sub" || r.kind === "total";
  return (
    <tr className={cx(r.kind === "total" ? "border-b-4 border-double border-signal" : !strong && "border-b border-line")}>
      <th scope="row" className={cx("min-w-44 py-1.5 text-left", strong ? "font-semibold" : "font-normal", r.kind === "account" && "pl-3")}>
        {r.code ? (
          <Link href={`/journal?code=${r.code}&from=${range.from}&to=${range.to}`} className="group inline-block py-0.5">
            <span className="tnum mr-2 text-xs text-signal">{r.code}</span><span className="group-hover:text-teal-hi group-hover:underline">{r.label}</span>
          </Link>
        ) : r.label}
        {r.note && <span className="ml-2 text-xs font-normal text-signal">{r.note}</span>}
      </th>
      {r.cells.map((n, i) => (
        <td key={i} className={cx("tnum whitespace-nowrap py-1.5 pl-4 text-right", strong && "border-t border-signal font-semibold", multi && i > 0 && "text-signal")}>{num(n)}</td>
      ))}
    </tr>
  );
}
