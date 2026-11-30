"use client";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { eatDate } from "@/lib/client";
import type { BooksInfo, StatementsResponse } from "@/lib/books";
import { formatTzs } from "@/lib/money";
import { useStore } from "../store";
import { useApi } from "../use-api";
import { Button, cx, ErrorState, Field, Loading, Notice, PageHeader, Select } from "../ui";
import { BooksGate, DateField, fmtDay, fmtMonth, Tabs } from "./bits";
import { buildSheet, exportSheets, faults, rangeLabel, SHEETS, SheetView, type SheetKey } from "./statement-tables";

const TABS = [...SHEETS, ["all", "All"]] as const;
const KINDS = { month: 1, quarter: 3, year: 12 } as const;
type Kind = keyof typeof KINDS | "custom";
const DAY = /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/;

const addMonths = (m: string, n: number) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

export function StatementsView() {
  return <Suspense fallback={<Loading />}><BooksGate>{(info, reload) => <Inner info={info} reloadInfo={reload} />}</BooksGate></Suspense>;
}

/** Sales post as they happen: refetch at most every 10 seconds while orders move. */
function useLive(refresh: () => void, on: boolean) {
  const { seq } = useStore();
  const seen = useRef(seq), timer = useRef<ReturnType<typeof setTimeout>>(undefined), fn = useRef(refresh);
  useEffect(() => { fn.current = refresh; });
  useEffect(() => {
    if (!on || seq === seen.current || timer.current) return;
    timer.current = setTimeout(() => { timer.current = undefined; fn.current(); }, 10_000);
    seen.current = seq;
  }, [seq, on]);
  useEffect(() => () => { clearTimeout(timer.current); timer.current = undefined; }, []);
}

function Inner({ info, reloadInfo }: { info: BooksInfo & { from: string }; reloadInfo: () => void }) {
  const { business } = useStore();
  const sp = useSearchParams();
  // The URL holds the view, so coming back from an account keeps it.
  const set = (patch: Record<string, string>) => {
    const q = new URLSearchParams(window.location.search);   // `sp` can lag behind two quick changes
    for (const [k, v] of Object.entries(patch)) q.set(k, v);
    window.history.replaceState(null, "", `?${q}`);
  };
  const { today } = info, thisMonth = today.slice(0, 7), firstMonth = info.from.slice(0, 7);
  const tab = TABS.find(([k]) => k === sp.get("tab"))?.[0] ?? "income";
  const kind: Kind = sp.get("kind") === "custom" ? "custom" : sp.get("kind") === "quarter" ? "quarter" : sp.get("kind") === "year" ? "year" : "month";
  const compare = ["previous", "year"].find((c) => c === sp.get("compare")) ?? "none";
  const raw = sp.get("at") ?? "", at = !/^\d{4}-(0[1-9]|1[0-2])$/.test(raw) || raw > thisMonth ? thisMonth : raw < firstMonth ? firstMonth : raw;

  // Quarters and years follow the financial year.
  const len = kind === "custom" ? 1 : KINDS[kind];
  const start = addMonths(at, -((Number(at.slice(5)) - (info.yearEndMonth % 12) - 1 + 12) % len));
  const from = kind === "custom" ? sp.get("from") ?? (info.from > `${thisMonth}-01` ? info.from : `${thisMonth}-01`) : `${start}-01`;
  const to = kind === "custom" ? sp.get("to") ?? today : dayBefore(`${addMonths(start, len)}-01`);
  const valid = DAY.test(from) && DAY.test(to) && from <= to && to >= info.from;
  const label = kind === "month" ? fmtMonth(start) : kind === "quarter" ? `${fmtMonth(start)} to ${fmtMonth(addMonths(start, 2))}` : `Year to ${fmtDay(to)}`;

  const { data, error, loading, reload } = useApi<StatementsResponse>(valid ? `/books/statements?from=${from}&to=${to}&compare=${compare}` : null);
  useLive(() => { if (eatDate(Date.now()) !== today) reloadInfo(); reload(); }, valid && to >= today);

  const keys: SheetKey[] = tab === "all" ? SHEETS.map(([k]) => k) : [tab];
  const sheets = data ? keys.map((k) => buildSheet(k, data, today)) : [];
  const provisional = !!data && (!info.closedThrough || data.range.to.slice(0, 7) > info.closedThrough);
  const stale = loading && !!data && (data.range.to !== to || data.range.from !== (from < info.from ? info.from : from));   // not a live refresh
  const wrong = data ? faults(data) : [];

  return (
    <>
      <div className="no-print">
        <PageHeader title="Statements" sub="Worked out from the ledger as it stands. Sales appear here as they are paid."
          actions={<>
            <Button disabled={!data || stale} onClick={() => data && exportSheets(sheets, business, `${tab === "all" ? "statements" : tab}-${data.range.from}_${data.range.to}.csv`)}>Export CSV</Button>
            <Button disabled={!data || stale} onClick={() => window.print()}>{tab === "all" ? "Print full pack" : "Print"}</Button>
          </>} />
        <div className="mb-5 grid grid-cols-2 items-end gap-3 lg:flex lg:flex-wrap">
          <Field label="Period">{(id) => (
            <Select id={id} value={kind} onChange={(e) => set({ kind: e.target.value })}>
              <option value="month">Month</option><option value="quarter">Quarter</option><option value="year">Financial year</option><option value="custom">Chosen dates</option>
            </Select>
          )}</Field>
          <Field label="Compare with">{(id) => (
            <Select id={id} value={compare} onChange={(e) => set({ compare: e.target.value })}>
              <option value="none">Nothing</option><option value="previous">Period before</option><option value="year">Last year</option>
            </Select>
          )}</Field>
          {kind === "custom" ? <>
            <DateField label="From" value={from} min={info.from} max={to || today} onChange={(v) => set({ from: v, to })} />
            <DateField label="To" value={to} min={from || info.from} max={today} onChange={(v) => set({ from, to: v })} />
          </> : (
            <div className="col-span-2 flex items-center gap-2" role="group" aria-label="Change period">
              <Button aria-label="Earlier period" disabled={start <= firstMonth} onClick={() => set({ at: addMonths(start, -1) })}>‹</Button>
              <p aria-live="polite" className="min-w-0 flex-1 text-center text-sm font-medium lg:min-w-64">{label}</p>
              <Button aria-label="Later period" disabled={addMonths(start, len) > thisMonth} onClick={() => set({ at: addMonths(start, len) })}>›</Button>
            </div>
          )}
        </div>
        <Tabs tabs={TABS} value={tab} onChange={(t) => set({ tab: t })} />
      </div>

      {!valid ? <Notice>Choose a start date on or before the end date. The books start on {fmtDay(info.from)}.</Notice>
        : error && !data ? <ErrorState message={error} onRetry={reload} /> : !data ? <Loading /> : (
          <div aria-busy={loading} className={cx("space-y-4 transition-opacity", stale && "opacity-60")}>
            {error && <div className="no-print"><Notice>{error} Showing the last figures loaded.</Notice></div>}
            {wrong.length > 0 && (
              <Notice tone="crit">
                <p className="text-base font-semibold">Do not rely on these statements: they do not agree with each other.</p>
                <ul className="mt-1 list-disc pl-5">{wrong.map((w) => <li key={w}>{w}</li>)}</ul>
                <p className="mt-1">This is a fault in the system, not in what you entered. Please report it.</p>
              </Notice>
            )}
            <Summary r={data} />
            {(provisional || data.range.from > from || (compare !== "none" && (!data.compare || data.range.to > today))) && (
              <div className="no-print"><Notice>
                {data.range.from > from && <p>The books start on {fmtDay(info.from)}, so nothing earlier is included.</p>}
                {provisional && <p>{data.range.to >= today ? "To date. " : ""}{fmtMonth((data.range.to > today ? today : data.range.to).slice(0, 7))} is not closed, so these figures can still change. Cost of sales uses what was bought until stock is counted.</p>}
                {compare !== "none" && !data.compare && <p>The books were not running in the period to compare with.</p>}
                {data.compare && data.range.to > today && <p>This period is only to date; {rangeLabel(data.compare, today)} is shown whole.</p>}
              </Notice></div>
            )}
            {sheets.map((s) => <SheetView key={s.key} sheet={s} business={business} provisional={provisional} range={{ from: data.range.from, to: data.range.to > today ? today : data.range.to }} />)}
            <footer className="statement-sign hidden print:block">
              <p className="text-xs">Prepared {fmtDay(today)} from the ledger. Every figure is the sum of posted entries.</p>
              <div className="mt-12 grid grid-cols-2 gap-10 text-sm">
                {["Owner", "Accountant"].map((who) => <p key={who} className="border-t border-mist pt-1">{who}: name, signature and date</p>)}
              </div>
            </footer>
          </div>
        )}
    </>
  );
}

/** The few figures an owner asks for first. */
function Summary({ r: { current: c, prior: p } }: { r: StatementsResponse }) {
  const pct = (n: number | null) => (n === null ? "–" : `${n}%`);
  const wc = (s: typeof c) => s.balance.totalCurrentAssets - s.balance.currentLiabilities.total;
  const items: [string, string, string | undefined, boolean][] = [
    [c.income.netProfit < 0 ? "Loss" : "Net profit", formatTzs(c.income.netProfit), p && formatTzs(p.income.netProfit), c.income.netProfit < 0],
    ["Gross margin", pct(c.ratios.grossMargin), p && pct(p.ratios.grossMargin), false],
    ["Staff costs to revenue", pct(c.ratios.staffToRevenue), p && pct(p.ratios.staffToRevenue), false],
    ["Cash at the end", formatTzs(c.cash.closing), p && formatTzs(p.cash.closing), c.cash.closing < 0],
    ["Working capital", formatTzs(wc(c)), p && formatTzs(wc(p)), wc(c) < 0],
    ["Current ratio", c.ratios.currentRatio?.toFixed(2) ?? "–", p && (p.ratios.currentRatio?.toFixed(2) ?? "–"), false],
  ];
  return (
    <dl className="no-print grid grid-cols-2 gap-x-6 gap-y-3 border-y border-line py-3 sm:grid-cols-3 lg:grid-cols-6">
      {items.map(([label, value, was, bad]) => (
        <div key={label}>
          <dt className="text-xs text-signal">{label}</dt>
          <dd className={cx("tnum font-semibold", bad && "text-crit")}>{value}{was !== undefined && <span className="block text-xs font-normal text-signal">was {was}</span>}</dd>
        </div>
      ))}
    </dl>
  );
}
