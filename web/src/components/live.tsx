"use client";
import { useMemo } from "react";
import type { Order, Table } from "@/lib/types";
import { eatDayStart, fmtAge, fmtTime } from "@/lib/client";
import { methodName } from "@/lib/pay-methods";
import { Amount, Figures, Status } from "./office-bits";
import { itemCount, OrderLine, plural, TYPE_LABEL } from "./order-bits";
import { orderTableName, staffName, useNow, useStore } from "./store";
import { Card, cx, Empty, Loading, PageHeader } from "./ui";

type TableState = "free" | "occupied" | "billing";
function tableState(orders: Order[]): TableState {
  if (orders.some((o) => o.status === "billing")) return "billing";
  return orders.length ? "occupied" : "free";
}
const STATE: Record<TableState, { label: string; tone: "neutral" | "teal" | "warn"; tile?: string }> = {
  free: { label: "Free", tone: "neutral" },
  occupied: { label: "Occupied", tone: "teal", tile: "bg-tint" },
  billing: { label: "Billing", tone: "warn", tile: "bg-warn/10" },
};

function Floor({ tables, open, now }: { tables: Table[]; open: Order[]; now: number }) {
  const s = useStore();
  const zones = new Map<string, Table[]>();
  for (const t of tables) zones.set(t.zone ?? "", [...(zones.get(t.zone ?? "") ?? []), t]);
  if (!zones.size) return <Empty>No tables yet. Add them under Tables.</Empty>;
  return (
    <div className="space-y-4">
      {[...zones].map(([zone, ts]) => (
        <div key={zone}>
          {zone && <h3 className="mb-2 text-signal">{zone}</h3>}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {ts.map((t) => {
              const os = open.filter((o) => o.tableId === t.id);
              const st = STATE[tableState(os)];
              return (
                <li key={t.id} className={cx("card flex min-h-32 flex-col justify-between gap-3 p-3.5", st.tile)}>
                  <div>
                    <p className="flex items-baseline justify-between gap-2"><span className="min-w-0 truncate text-lg font-semibold">{t.name}</span>{os.length > 0 && <span className="tnum text-sm whitespace-nowrap">{fmtAge(now - Math.min(...os.map((o) => o.createdAt)))}</span>}</p>
                    <p className="text-sm text-signal">{t.seats} seats{os.length > 0 && ` · ${staffName(s.staff, os[0].staffId)}`}{os.length > 1 && ` · ${os.length} checks`}</p>
                  </div>
                  <div>
                    <Status tone={st.tone}>{st.label}</Status>
                    {os.length > 0 && <p><Amount n={os.reduce((n, o) => n + o.total, 0)} className="font-semibold" /></p>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function LiveView() {
  const s = useStore();
  const now = useNow(30000);
  const view = useMemo(() => {
    const start = eatDayStart(now);
    const paid = s.orders.filter((o) => o.status === "paid" && (o.closedAt ?? o.updatedAt) >= start);
    const gross = paid.reduce((n, o) => n + o.total, 0);
    const vat = paid.reduce((n, o) => n + o.vat, 0);
    const open = s.orders.filter((o) => o.status === "open" || o.status === "billing").sort((a, b) => b.createdAt - a.createdAt);
    // Takings per channel; change is handed back in cash (same rule as reports).
    const byMethod = new Map<string, number>();
    for (const o of paid) {
      for (const p of o.payments) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amount);
      if (o.paid > o.total) byMethod.set("cash", (byMethod.get("cash") ?? 0) - (o.paid - o.total));
    }
    const recent = [...paid].sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0)).slice(0, 8);
    return { n: paid.length, gross, vat, avg: paid.length ? Math.round(gross / paid.length) : 0, open, recent, byMethod: [...byMethod].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) };
  }, [s.orders, now]);

  if (!now || !s.business) return <Loading />;
  const tables = s.tables.filter((t) => t.active), busy = tables.filter((t) => view.open.some((o) => o.tableId === t.id)).length;
  const line = (o: Order, ...details: string[]) => <OrderLine o={o} business={s.business} place={orderTableName(s.tables, o) ?? TYPE_LABEL[o.type]} details={[staffName(s.staff, o.staffId), ...details]} />;
  return (
    <>
      <PageHeader title="Live" sub="Today, Africa/Dar es Salaam time" />
      <Figures items={[
        { label: "Gross sales", value: <Amount n={view.gross} /> },
        { label: "Paid orders", value: view.n },
        { label: `VAT (${s.business.vatRatePercent}%)`, value: <Amount n={view.vat} />, sub: "included in gross" },
        { label: "Average ticket", value: <Amount n={view.avg} /> },
      ]} />

      {s.business.vertical === "restaurant" && (
        <section className="mt-8" aria-labelledby="floor">
          <h2 id="floor" className="mb-3 text-lg font-medium">Floor {tables.length > 0 && <span className="ml-1 text-base font-normal text-signal">{busy} of {tables.length} occupied</span>}</h2>
          <Floor tables={tables} open={view.open} now={now} />
        </section>
      )}

      <div className="mt-8 grid items-start gap-4 *:min-w-0 lg:grid-cols-2">
        <Card>
          <h2 className="text-lg font-medium">Open orders <span className="ml-1 text-base font-normal text-signal">{view.open.length}</span></h2>
          {view.open.length === 0 ? <p className="mt-1 text-signal">No open orders right now.</p> : (
            <ul className="-mb-3 mt-1 divide-y divide-line">
              {view.open.map((o) => <li key={o.id} className="py-3">{line(o, plural(itemCount(o), "item"), fmtAge(now - o.createdAt))}</li>)}
            </ul>
          )}
        </Card>

        <Card>
          <h2 className="text-lg font-medium">Payments today</h2>
          {view.recent.length === 0 ? <p className="mt-1 text-signal">No payments yet today.</p> : (
            <>
              <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 rounded-xl bg-raised px-3.5 py-3" aria-label="How people paid">
                {view.byMethod.map(([m, v]) => <li key={m}><span className="block text-sm text-signal">{methodName(s.business, m)}</span><Amount n={v} className="font-semibold" /></li>)}
              </ul>
              <ul className="-mb-3 mt-1 divide-y divide-line">
                {view.recent.map((o) => <li key={o.id} className="py-3">{line(o, fmtTime(o.closedAt ?? o.updatedAt))}</li>)}
              </ul>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
