"use client";
import { useEffect, useState } from "react";
import { downloadCsv, eatDate, eatDateToMs } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { methodName, offeredMethods } from "@/lib/pay-methods";
import type { Business } from "@/lib/types";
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

function Bar({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  return (
    <li className="space-y-1">
      <div className="flex justify-between gap-3 text-sm"><span className="truncate">{label}</span><span className="tnum shrink-0 text-signal">{text}</span></div>
      <div className="h-2 rounded-full bg-line" role="presentation"><div className="h-2 rounded-full bg-teal" style={{ width: `${max ? Math.max(2, (value / max) * 100) : 0}%` }} /></div>
    </li>
  );
}

export function ReportsView() {
  const { business } = useStore();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const range = (days: number) => { const t = Date.now(); setFrom(eatDate(t - (days - 1) * DAY)); setTo(eatDate(t)); };
  useEffect(() => { const id = setTimeout(() => range(7), 0); return () => clearTimeout(id); }, []);

  const valid = !!from && !!to && from <= to && eatDateToMs(to) - eatDateToMs(from) < 93 * DAY;
  const { data, error, loading, reload } = useApi<Summary>(valid ? `/reports/summary?from=${from}&to=${to}` : null);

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
      <PageHeader title="Reports" sub="Paid orders only. Africa/Dar es Salaam days." actions={<Button onClick={exportCsv} disabled={!data || (data.orders === 0 && !Object.keys(data.unfinished).length)}>Export CSV</Button>} />
      <div className="mb-5 grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="From">{(id) => <Input id={id} type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />}</Field>
        <Field label="To" error={from && to && !valid ? "Range must be 1–93 days" : undefined}>{(id) => <Input id={id} type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />}</Field>
        <div className="col-span-2 flex gap-2 sm:col-span-1">
          <Button onClick={() => range(1)}>Today</Button><Button onClick={() => range(7)}>7 days</Button><Button onClick={() => range(30)}>30 days</Button>
        </div>
      </div>

      {error && !data ? <ErrorState message={error} onRetry={reload} /> : !data ? (valid ? <Loading /> : null) : (
        <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"} aria-busy={loading}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Card><p className="text-sm text-signal">Gross</p><p className="tnum mt-1 text-2xl font-semibold">{formatTzs(data.gross)}</p></Card>
            <Card><p className="text-sm text-signal">Net (excl. VAT)</p><p className="tnum mt-1 text-2xl font-semibold">{formatTzs(data.net)}</p></Card>
            <Card><p className="text-sm text-signal">VAT</p><p className="tnum mt-1 text-2xl font-semibold">{formatTzs(data.vat)}</p></Card>
            <Card><p className="text-sm text-signal">Discounts</p><p className={cx("tnum mt-1 text-2xl font-semibold", data.discounts > 0 && "text-warn")}>{formatTzs(data.discounts)}</p></Card>
            <Card><p className="text-sm text-signal">Orders</p><p className="tnum mt-1 text-2xl font-semibold">{data.orders}</p></Card>
          </div>
          {data.orders === 0 ? <div className="mt-6 space-y-3"><Empty>No paid orders in this period.</Empty><Unfinished d={data} b={business} /></div> : (
            <div className="mt-6 grid gap-4 *:min-w-0 lg:grid-cols-2">
              <Card className="lg:col-span-2"><Received d={data} b={business} /></Card>
              <Card className="lg:col-span-2">
                <h2 className="mb-3 font-semibold">Sales by day</h2>
                <Days days={fillDays(data.byDay, from, to)} />
              </Card>
              <Card className="lg:col-span-2">
                <h2 className="mb-3 font-semibold">By staff</h2>
                <ul className="space-y-3">
                  {data.byStaff.map((x) => <Bar key={x.staffId} label={x.name} value={x.gross} max={Math.max(...data.byStaff.map((y) => y.gross))} text={`${formatTzs(x.gross)} · ${x.orders} ${x.orders === 1 ? "order" : "orders"}`} />)}
                </ul>
              </Card>
              <Card className="lg:col-span-2">
                <h2 className="mb-3 font-semibold">Top products</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-signal"><tr><th scope="col" className="py-2 pr-3 font-medium">Product</th><th scope="col" className="px-3 py-2 text-right font-medium">Qty</th><th scope="col" className="py-2 pl-3 text-right font-medium">Sales</th></tr></thead>
                    <tbody className="divide-y divide-line">
                      {data.topProducts.map((p) => <tr key={p.productId}><td className="py-2 pr-3">{p.name}</td><td className="tnum px-3 py-2 text-right">{p.qty}</td><td className="tnum py-2 pl-3 text-right">{formatTzs(p.amount)}</td></tr>)}
                    </tbody>
                  </table>
                </div>
              </Card>
            </div>
          )}
        </div>
      )}
    </>
  );
}

/** Most money first. A method the till offers is listed at zero too, so that nothing received is an answer and not a gap. */
const methodRows = (d: Summary, b: Business | null): [string, number][] =>
  [...new Set([...offeredMethods(b).map((m) => m.id), ...Object.keys(d.byMethod)])].map((m): [string, number] => [m, d.byMethod[m] ?? 0]).sort((x, y) => y[1] - x[1]);
const usedMethods = (d: Summary, b: Business | null) => methodRows(d, b).filter(([, v]) => v !== 0).map(([m]) => m);
const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function Received({ d, b }: { d: Summary; b: Business | null }) {
  const rows = methodRows(d, b), used = usedMethods(d, b), num = "tnum whitespace-nowrap py-2 pl-3 text-right", head = "whitespace-nowrap py-2 pl-3 text-right font-medium";
  return (
    <>
      <h2 className="font-semibold">Money received</h2>
      <p className="mb-2 text-sm text-signal">How much came in through each payment method. Change given back is already taken off cash.</p>
      <table className="w-full text-left text-sm">
        <thead className="text-signal"><tr><th scope="col" className="py-2 font-medium">Method</th><th scope="col" className={head}>Payments</th><th scope="col" className={cx(head, "hidden sm:table-cell")}>Share</th><th scope="col" className={head}>Received</th></tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map(([m, v]) => (
            <tr key={m} className={v ? undefined : "text-signal"}>
              <th scope="row" className="break-words py-2 font-medium">{methodName(b, m)}</th><td className={num}>{d.payments[m] ?? 0}</td>
              <td className={cx(num, "hidden sm:table-cell")}>{Math.round((v / d.gross) * 100) || 0}%</td><td className={cx(num, "text-base font-semibold")}>{formatTzs(v)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="border-t-2 border-line font-semibold">
          <th scope="row" className="py-2">Total</th><td className={num}>{Object.values(d.payments).reduce((x, y) => x + y, 0)}</td><td className="hidden sm:table-cell" /><td className={cx(num, "text-base text-teal-hi")}>{formatTzs(d.gross)}</td>
        </tr></tfoot>
      </table>
      <Unfinished d={d} b={b} />
      {d.byDay.length > 1 && <>
        <h3 className="mb-1 mt-5 text-sm font-semibold">Each day</h3>
        <div className="max-h-96 overflow-auto" role="region" aria-label="Money received each day" tabIndex={0}>
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 bg-surface text-signal"><tr><th scope="col" className="py-2 font-medium">Day</th>{used.map((m) => <th key={m} scope="col" className={head}>{methodName(b, m)}</th>)}<th scope="col" className={head}>Total</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.byDay.map((x) => (
                <tr key={x.date}><th scope="row" className="whitespace-nowrap py-2 font-medium">{dayName(x.date)}</th>
                  {used.map((m) => <td key={m} className={cx(num, !x.byMethod[m] && "text-signal")}>{(x.byMethod[m] ?? 0).toLocaleString("en-US")}</td>)}<td className={cx(num, "font-semibold")}>{x.gross.toLocaleString("en-US")}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
    </>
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

function Days({ days }: { days: Summary["byDay"] }) {
  const max = Math.max(1, ...days.map((d) => d.gross));
  const step = Math.ceil(days.length / 10);
  return (
    <div className="overflow-x-auto">
      <ul className="flex h-44 min-w-full items-end gap-1" style={{ minWidth: days.length > 31 ? days.length * 14 : undefined }}>
        {days.map((d, i) => (
          <li key={d.date} className="group relative mx-auto flex h-full min-w-0 max-w-16 flex-1 flex-col justify-end" aria-label={`${d.date}: ${formatTzs(d.gross)}, ${d.orders} orders`} title={`${d.date}: ${formatTzs(d.gross)} · ${d.orders} orders`}>
            <div className="flex min-h-0 flex-1 items-end"><div className="w-full rounded-t-md bg-teal transition-colors group-hover:bg-teal-hi" style={{ height: `${Math.max(d.gross ? 2 : 0, (d.gross / max) * 100)}%` }} /></div>
            <span className="mt-1 h-4 text-center text-[10px] leading-4 text-signal">{i % step === 0 ? d.date.slice(5).replace("-", "/") : ""}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-signal">Peak day {formatTzs(max)}. Hover or focus a bar for details.</p>
    </div>
  );
}
