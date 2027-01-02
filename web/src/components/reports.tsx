"use client";
import "./delve.css";
import { useEffect, useState, type CSSProperties } from "react";
import { downloadCsv, eatDate, eatDateToMs } from "@/lib/client";
import { formatTzs, METHOD_LABEL } from "@/lib/money";
import { useApi } from "./use-api";
import { DishThumb } from "./dish";
import { Button, Card, cx, Empty, ErrorState, Field, Input, Loading, PageHeader } from "./ui";

interface Summary {
  orders: number; gross: number; vat: number; net: number; discounts: number;
  byMethod: Record<string, number>;
  byDay: { date: string; orders: number; gross: number }[];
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
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const range = (days: number) => { const t = Date.now(); setFrom(eatDate(t - (days - 1) * DAY)); setTo(eatDate(t)); };
  useEffect(() => { const id = setTimeout(() => range(7), 0); return () => clearTimeout(id); }, []);

  const valid = !!from && !!to && from <= to && eatDateToMs(to) - eatDateToMs(from) < 93 * DAY;
  const { data, error, loading, reload } = useApi<Summary>(valid ? `/reports/summary?from=${from}&to=${to}` : null);

  function exportCsv() {
    if (!data) return;
    const pct = (v: number) => (data.gross ? Math.round((v / data.gross) * 1000) / 10 : 0);
    downloadCsv(`report-${from}_${to}.csv`, [
      ["DELVE POS sales report", `${from} to ${to}`, "Paid orders only; amounts in TZS"], [],
      ["Summary"], ["Orders", data.orders], ["Gross (after discounts)", data.gross], ["VAT", data.vat], ["Net", data.net], ["Discounts", data.discounts], [],
      ["By day"], ["Date", "Orders", "Gross"], ...fillDays(data.byDay, from, to).map((d) => [d.date, d.orders, d.gross]), [],
      ["By payment method"], ["Method", "Amount", "Share %"], ...methodRows(data).map(([m, v]) => [METHOD_LABEL[m] ?? m, v, pct(v)]), [],
      ["Top products"], ["Product", "Qty", "Sales"], ...data.topProducts.map((p) => [p.name, p.qty, p.amount]), [],
      ["By staff"], ["Staff", "Orders", "Gross"], ...data.byStaff.map((x) => [x.name, x.orders, x.gross]),
    ]);
  }

  return (
    <>
      <PageHeader title="Reports" sub="Paid orders only. Africa/Dar es Salaam days." actions={<Button onClick={exportCsv} disabled={!data || data.orders === 0}>Export CSV</Button>} />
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
            <Card><p className="text-sm text-signal">Gross</p><p className="tnum mt-1 text-xl font-semibold whitespace-nowrap">{formatTzs(data.gross)}</p></Card>
            <Card><p className="text-sm text-signal">Net (excl. VAT)</p><p className="tnum mt-1 text-xl font-semibold whitespace-nowrap">{formatTzs(data.net)}</p></Card>
            <Card><p className="text-sm text-signal">VAT</p><p className="tnum mt-1 text-xl font-semibold whitespace-nowrap">{formatTzs(data.vat)}</p></Card>
            <Card><p className="text-sm text-signal">Discounts</p><p className={cx("tnum mt-1 text-xl font-semibold whitespace-nowrap", data.discounts > 0 && "text-warn")}>{formatTzs(data.discounts)}</p></Card>
            <Card><p className="text-sm text-signal">Orders</p><p className="tnum mt-1 text-xl font-semibold">{data.orders}</p></Card>
          </div>
          {data.orders === 0 ? <div className="mt-6"><Empty>No paid orders in this period.</Empty></div> : (
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              <Card className="lg:col-span-2">
                <h2 className="mb-3 font-semibold">Sales by day</h2>
                <Days days={fillDays(data.byDay, from, to)} />
              </Card>
              <Card>
                <h2 className="mb-3 font-semibold">By payment method</h2>
                <ul className="space-y-3">
                  {methodRows(data).map(([m, v]) => <Bar key={m} label={METHOD_LABEL[m] ?? m} value={v} max={data.gross} text={`${formatTzs(v)} · ${data.gross ? Math.round((v / data.gross) * 100) : 0}%`} />)}
                </ul>
                <p className="mt-3 text-xs text-signal">Change is handed back in cash, so it is taken off the cash figure.</p>
              </Card>
              <Card>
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
                      {data.topProducts.map((p) => <tr key={p.productId}><td className="py-1.5 pr-3"><span className="flex min-h-9 items-center gap-3"><DishThumb line={p} among={data.topProducts} className="size-9 print:hidden" />{p.name}</span></td><td className="tnum px-3 py-2 text-right">{p.qty}</td><td className="tnum py-2 pl-3 text-right">{formatTzs(p.amount)}</td></tr>)}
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

const methodRows = (d: Summary) => Object.entries(d.byMethod).filter(([, v]) => v !== 0).sort((a, b) => b[1] - a[1]);

/** Server returns only days with sales; show every day in range so gaps are visible. */
function fillDays(rows: Summary["byDay"], from: string, to: string): Summary["byDay"] {
  const m = new Map(rows.map((r) => [r.date, r]));
  const out: Summary["byDay"] = [];
  for (let t = eatDateToMs(from); t <= eatDateToMs(to); t += DAY) {
    const d = eatDate(t);
    out.push(m.get(d) ?? { date: d, orders: 0, gross: 0 });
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
            <div className="flex min-h-0 flex-1 items-end"><div className="tube mx-auto w-full max-w-12" style={{ height: `${Math.max(d.gross ? 2 : 0, (d.gross / max) * 100)}%`, background: d.gross === max ? "var(--gold)" : `var(--chart-${i % 2 ? 2 : 1})`, "--i": Math.min(i, 12) } as CSSProperties} /></div>
            <span className="mt-1 h-4 text-center text-[10px] leading-4 text-signal">{i % step === 0 ? d.date.slice(5).replace("-", "/") : ""}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-signal">Peak day {formatTzs(max)}. It is the gold bar. Point at a bar for details.</p>
    </div>
  );
}
