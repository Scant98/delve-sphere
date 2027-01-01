"use client";
import { useEffect, useState } from "react";
import { downloadCsv, eatDate, eatDateToMs, fmtDateTime, fmtTime } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { methodName, offeredMethods } from "@/lib/pay-methods";
import type { Business, ShiftClose } from "@/lib/types";
import { Amount, chip, Figures } from "./office-bits";
import { useStore } from "./store";
import { useApi } from "./use-api";
import { Button, Card, cx, Empty, ErrorState, Field, Input, Loading, PageHeader } from "./ui";

interface Summary {
  orders: number; gross: number; vat: number; net: number; discounts: number;
  /** Amount and number of payments per method; `unfinished` = taken on bills that are still open. */
  byMethod: Record<string, number>; payments: Record<string, number>; unfinished: Record<string, number>;
  byDay: { date: string; orders: number; gross: number; byMethod: Record<string, number> }[];
  topProducts: { productId: string; name: string; qty: number; amount: number }[];
  byStaff: { staffId: string; name: string; orders: number; gross: number }[];
}
const DAY = 86_400_000;
const count = (n: number) => n.toLocaleString("en-US");
const PERIODS: [number, string][] = [[1, "Today"], [7, "7 days"], [30, "30 days"]];
/** Bars are drawn with backgrounds, which browsers leave out on paper unless told. */
const INK = "bg-teal [-webkit-print-color-adjust:exact] [print-color-adjust:exact]";

function Bar({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  return (
    <li>
      <div className="flex flex-wrap justify-between gap-x-3"><span className="min-w-0 break-words font-medium">{label}</span><span className="tnum whitespace-nowrap text-signal">{text}</span></div>
      <div className="mt-1.5 h-2 rounded-full bg-raised" role="presentation"><div className={cx("h-2 rounded-full", INK)} style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} /></div>
    </li>
  );
}

export function ReportsView() {
  const { business } = useStore();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [period, setPeriod] = useState(7);   // 0: days of your own
  const range = (days: number) => { const t = Date.now(); setFrom(eatDate(t - (days - 1) * DAY)); setTo(eatDate(t)); setPeriod(days); };
  useEffect(() => { const id = setTimeout(() => range(7), 0); return () => clearTimeout(id); }, []);

  const valid = !!from && !!to && from <= to && eatDateToMs(to) - eatDateToMs(from) < 93 * DAY;
  const { data, error, loading, reload } = useApi<Summary>(valid ? `/reports/summary?from=${from}&to=${to}` : null);

  const shifts = useApi<ShiftClose[]>(valid ? `/shift/closes?from=${from}&to=${to}` : null);

  function exportCsv() {
    if (!data) return;
    const used = usedMethods(data, business), left = Object.entries(data.unfinished);
    const pct = (v: number) => (data.gross ? Math.round((v / data.gross) * 1000) / 10 : 0);
    downloadCsv(`report-${from}_${to}.csv`, [
      ["DELVE POS sales report", `${from} to ${to}`, "Paid orders only; amounts in TZS"], [],
      ["Summary"], ["Orders", data.orders], ["Gross (after discounts)", data.gross], ["VAT", data.vat], ["Net", data.net], ["Discounts", data.discounts], [],
      ["By day"], ["Date", "Orders", "Gross"], ...fillDays(data.byDay, from, to).map((d) => [d.date, d.orders, d.gross]), [],
      ["Money received by payment method"], ["Method", "Payments", "Amount", "Share %"], ...methodRows(data, business).map(([m, v]) => [methodName(business, m), data.payments[m] ?? 0, v, pct(v)]), [],
      ["Money received by day"], ["Date", ...used.map((m) => methodName(business, m)), "Total"], ...data.byDay.map((d) => [d.date, ...used.map((m) => d.byMethod[m] ?? 0), d.gross]), [],
      ...(left.length ? [["Taken on bills not finished yet (not in the figures above)"], ["Method", "Amount"], ...left.map(([m, v]) => [methodName(business, m), v]), []] : []),
      ["Top products"], ["Product", "Qty", "Sales"], ...data.topProducts.map((p) => [p.name, p.qty, p.amount]), [],
      ["By staff"], ["Staff", "Orders", "Gross"], ...data.byStaff.map((x) => [x.name, x.orders, x.gross]),
    ]);
  }

  return (
    <>
      <PageHeader title="Reports" sub="Paid orders only. Africa/Dar es Salaam days." actions={<Button className="no-print" onClick={exportCsv} disabled={!data || (data.orders === 0 && !Object.keys(data.unfinished).length)}>Export CSV</Button>} />
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div role="group" aria-label="Period" className="no-print flex gap-2 self-end">
          {PERIODS.map(([days, label]) => <button key={days} type="button" aria-pressed={period === days} onClick={() => range(days)} className={chip(period === days)}>{label}</button>)}
        </div>
        <div className="grid grow grid-cols-2 gap-3 *:min-w-0 sm:max-w-sm">
          <Field label="From">{(id) => <Input id={id} type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPeriod(0); }} />}</Field>
          <Field label="To" error={from && to && !valid ? "Range must be 1–93 days" : undefined}>{(id) => <Input id={id} type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPeriod(0); }} />}</Field>
        </div>
      </div>

      {error && !data ? <ErrorState message={error} onRetry={reload} /> : !data ? (valid ? <Loading /> : null) : (
        <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={loading}>
          <Figures items={[
            { label: "Gross", value: <Amount n={data.gross} /> },
            { label: "Net (excl. VAT)", value: <Amount n={data.net} /> },
            { label: "VAT", value: <Amount n={data.vat} /> },
            { label: "Discounts", value: <Amount n={data.discounts} className={data.discounts > 0 ? "text-warn" : undefined} /> },
            { label: "Orders", value: count(data.orders) },
          ]} />
          {data.orders === 0 ? <div className="mt-4 space-y-3"><Empty>No paid orders in this period.</Empty><Unfinished d={data} b={business} /></div> : (
            <div className="mt-4 grid items-start gap-4 *:min-w-0 lg:grid-cols-2">
              <Card className="lg:col-span-2"><Received d={data} b={business} /></Card>
              <Card className="break-inside-avoid lg:col-span-2">
                <h2 className="text-lg font-medium">Sales by day</h2>
                <Days days={fillDays(data.byDay, from, to)} />
              </Card>
              <Card className="break-inside-avoid">
                <h2 className="text-lg font-medium">By staff</h2>
                <ul className="mt-3 space-y-4">
                  {data.byStaff.map((x) => <Bar key={x.staffId} label={x.name} value={x.gross} max={Math.max(...data.byStaff.map((y) => y.gross))} text={`${formatTzs(x.gross)} · ${count(x.orders)} ${x.orders === 1 ? "order" : "orders"}`} />)}
                </ul>
              </Card>
              <Card>
                <h2 className="text-lg font-medium">Top products</h2>
                <table className="w-full text-left">
                  <thead className="border-b border-line text-sm text-signal"><tr><th scope="col" className="py-2 pr-3 font-medium">Product</th><th scope="col" className="px-3 py-2 text-right font-medium">Qty</th><th scope="col" className="py-2 pl-3 text-right font-medium">Sales</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {data.topProducts.map((p) => <tr key={p.productId}><td className="py-2 pr-3">{p.name}</td><td className="tnum px-3 py-2 text-right">{count(p.qty)}</td><td className="tnum py-2 pl-3 text-right font-medium whitespace-nowrap">{formatTzs(p.amount)}</td></tr>)}
                  </tbody>
                </table>
              </Card>
            </div>
          )}
        </div>
      )}
      {shifts.error ? <div className="mt-4"><ErrorState message={shifts.error} onRetry={shifts.reload} /></div> : !!shifts.data?.length && <Card className="mt-4"><Shifts list={shifts.data} b={business} /></Card>}
    </>
  );
}

/** Most money first. A method the till offers is listed at zero too, so that nothing received is an answer and not a gap. */
const methodRows = (d: Summary, b: Business | null): [string, number][] =>
  [...new Set([...offeredMethods(b).map((m) => m.id), ...Object.keys(d.byMethod)])].map((m): [string, number] => [m, d.byMethod[m] ?? 0]).sort((x, y) => y[1] - x[1]);
const usedMethods = (d: Summary, b: Business | null) => methodRows(d, b).filter(([, v]) => v !== 0).map(([m]) => m);
const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

/** What came in by each method, and the same for each day: side by side on a wide screen, unless the days have too many columns for half of it. */
function Received({ d, b }: { d: Summary; b: Business | null }) {
  const rows = methodRows(d, b), used = usedMethods(d, b), num = "tnum whitespace-nowrap py-2 pl-3 text-right", head = "whitespace-nowrap py-2 pl-3 text-right font-medium", days = d.byDay.length > 1;
  return (
    <div className={cx("grid gap-x-10 gap-y-6 *:min-w-0", days && used.length < 5 && "xl:grid-cols-[minmax(0,4fr)_minmax(0,5fr)]")}>
      <div>
        <h2 className="text-lg font-medium">Money received</h2>
        <p className="mb-1 text-sm text-signal">How much came in through each payment method. Change given back is already taken off cash.</p>
        <table className="w-full text-left">
          <thead className="border-b border-line text-sm text-signal"><tr><th scope="col" className="py-2 font-medium">Method</th><th scope="col" className={head}>Payments</th><th scope="col" className={cx(head, "hidden sm:table-cell")}>Share</th><th scope="col" className={head}>Received</th></tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map(([m, v]) => (
              <tr key={m} className={v ? undefined : "text-signal"}>
                <th scope="row" className="break-words py-2 font-medium">{methodName(b, m)}</th><td className={num}>{count(d.payments[m] ?? 0)}</td>
                <td className={cx(num, "hidden sm:table-cell")}>{Math.round((v / d.gross) * 100) || 0}%</td><td className={cx(num, "font-semibold")}>{formatTzs(v)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t-2 border-line font-semibold">
            <th scope="row" className="py-2.5">Total</th><td className={num}>{count(Object.values(d.payments).reduce((x, y) => x + y, 0))}</td><td className="hidden sm:table-cell" /><td className={cx(num, "text-lg text-teal-hi")}>{formatTzs(d.gross)}</td>
          </tr></tfoot>
        </table>
        <Unfinished d={d} b={b} />
      </div>
      {days && <div>
        <h3 className="text-lg font-medium break-after-avoid">Each day</h3>
        <p className="mb-1 text-sm text-signal break-after-avoid">In TZS, by the day the bill was paid.</p>
        <div className="max-h-96 overflow-auto print:max-h-none print:overflow-visible" role="region" aria-label="Money received each day" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-surface text-signal shadow-[0_1px_0_var(--color-line)]"><tr><th scope="col" className="py-2 font-medium">Day</th>{used.map((m) => <th key={m} scope="col" className={head}>{methodName(b, m)}</th>)}<th scope="col" className={head}>Total</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.byDay.map((x) => (
                <tr key={x.date}><th scope="row" className="whitespace-nowrap py-2 font-medium">{dayName(x.date)}</th>
                  {used.map((m) => <td key={m} className={cx(num, !x.byMethod[m] && "text-signal")}>{count(x.byMethod[m] ?? 0)}</td>)}<td className={cx(num, "font-semibold")}>{count(x.gross)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>}
    </div>
  );
}

function Unfinished({ d, b }: { d: Summary; b: Business | null }) {
  const rows = Object.entries(d.unfinished);
  return rows.length ? <p className="mt-3 text-sm text-warn">Also taken on bills that are not finished yet: {rows.map(([m, v]) => `${methodName(b, m)} ${formatTzs(v)}`).join(", ")}. It is counted here once the bill is fully paid.</p> : null;
}

/** Server returns only days with sales; show every day in range so gaps are visible. */
function fillDays(rows: Summary["byDay"], from: string, to: string): Summary["byDay"] {
  const m = new Map(rows.map((r) => [r.date, r]));
  const out: Summary["byDay"] = [];
  for (let t = eatDateToMs(from); t <= eatDateToMs(to); t += DAY) {
    const d = eatDate(t);
    out.push(m.get(d) ?? { date: d, orders: 0, gross: 0, byMethod: {} });
  }
  return out;
}

/** 1,500 -> "1.5k", 2,000,000 -> "2M": for the axis and above the bars, where the full amount has no room. */
const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(n < 1e7 ? 2 : 1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(n < 1e4 ? 1 : 0)}k` : String(n));
/** A round step, 1, 2 or 5 and noughts, that puts two to five lines under the highest bar. */
function stepFor(max: number) {
  const p = 10 ** Math.floor(Math.log10(max / 2));
  return [5, 2, 1].map((x) => x * p).find((x) => max / x >= 2) ?? p;
}
const dayMonth = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function Days({ days }: { days: Summary["byDay"] }) {
  if (!days.length) return null;   // a date was just cleared
  const best = days.reduce((a, d) => (d.gross > a.gross ? d : a)), step = stepFor(Math.max(1, best.gross)), lines = Math.ceil(best.gross / step) || 1, top = step * lines;
  const few = days.length <= 7, every = few ? 1 : days.length <= 31 ? Math.ceil(days.length / 5) : 7;
  return (
    <>
      <p className="text-sm text-signal">Best day: {dayName(best.date)}, {formatTzs(best.gross)}.</p>
      <div className="mt-6 flex text-xs text-signal">
        <div aria-hidden="true" className="tnum flex h-48 w-10 shrink-0 flex-col justify-between text-right leading-none">
          {Array.from({ length: lines + 1 }, (_, i) => <span key={i} className="h-0 -translate-y-1.5">{short(top - i * step)}</span>)}
        </div>
        <div className="min-w-0 flex-1 overflow-x-auto pt-5 pb-9 -mt-5">
          <div className="relative h-48 print:min-w-0!" style={{ minWidth: days.length > 31 ? days.length * 14 : undefined }}>
            <div aria-hidden="true" className="absolute inset-0 left-2 flex flex-col justify-between">{Array.from({ length: lines + 1 }, (_, i) => <span key={i} className="border-t border-line" />)}</div>
            <ul className="relative flex h-full items-end px-5">
              {days.map((d, i) => (
                <li key={d.date} className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end" title={`${dayName(d.date)}: ${formatTzs(d.gross)} · ${d.orders} orders`}>
                  <span className="sr-only">{dayName(d.date)}: {formatTzs(d.gross)}, {d.orders} orders</span>
                  {few && d.gross > 0 && <span aria-hidden="true" className="tnum mb-1 font-medium text-mist">{short(d.gross)}</span>}
                  <div className={cx("w-2/3 max-w-9 shrink-0 rounded-t transition-opacity group-hover:opacity-80", INK)} style={{ height: `${Math.max(d.gross ? 1 : 0, (d.gross / top) * 100)}%` }} />
                  {i % every === 0 && <span aria-hidden="true" className="absolute top-full mt-1.5 text-center whitespace-pre">{few ? dayName(d.date).replace(/ (\d+) \w+$/, "\n$1") : dayMonth(d.date)}</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}

/** What the cashiers counted against the till, and the waiters they confirmed (SPEC §15). */
function Shifts({ list, b }: { list: ShiftClose[]; b: Business | null }) {
  const head = "px-3 py-2 font-medium whitespace-nowrap", cell = "px-3 py-2.5 align-top";
  return (
    <>
      <h2 className="text-lg font-medium">Shifts closed</h2>
      <p className="mb-1 text-sm text-signal">What each cashier counted beside what the till expected, and each waiter&apos;s sales. Newest first.</p>
      <div className="overflow-x-auto" role="region" aria-label="Shifts closed" tabIndex={0}>
        <table className="w-full text-left">
          <thead className="border-b border-line text-sm text-signal"><tr><th scope="col" className={cx(head, "pl-0")}>Who</th><th scope="col" className={head}>Shift</th><th scope="col" className={cx(head, "text-right")}>Bills</th><th scope="col" className={cx(head, "text-right")}>Sales</th><th scope="col" className={cx(head, "pr-0")}>Result</th></tr></thead>
          <tbody className="divide-y divide-line">{list.map((c) => (
            <tr key={c.id}>
              <th scope="row" className={cx(cell, "pl-0 font-medium")}>{c.staffName}<span className="block text-sm font-normal text-signal">{c.kind === "waiter" ? "Waiter" : "Cashier"}</span></th>
              <td className={cx(cell, "whitespace-nowrap")}>{fmtDateTime(c.since ?? c.at)}{c.since && <span className="text-signal"> to {eatDate(c.since) === eatDate(c.at) ? fmtTime(c.at) : fmtDateTime(c.at)}</span>}</td>
              <td className={cx(cell, "tnum text-right")}>{count(c.sales)}</td><td className={cx(cell, "tnum text-right font-semibold whitespace-nowrap")}>{formatTzs(c.total)}</td>
              <td className={cx(cell, "min-w-52 pr-0 text-sm")}>
                {c.kind === "waiter" ? (c.status === "waiting" ? <span className="text-warn">Waiting for the cashier</span> : `Confirmed by ${c.byName ?? "the cashier"}`)
                  : Object.keys(c.off ?? {}).length ? Object.entries(c.off!).map(([m, n]) => <span key={m} className={cx("block font-medium", n < 0 ? "text-crit" : "text-warn")}>{methodName(b, m)}: {formatTzs(Math.abs(n))} {n < 0 ? "missing" : "too much"}</span>) : "Count is correct"}
                {c.kind === "cashier" && <span className="block text-signal">Cash counted {formatTzs(c.counted?.cash ?? 0)}, left in the drawer {formatTzs(c.left ?? 0)}</span>}
                {c.note && <span className="block break-words text-signal">Note: {c.note}</span>}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}
