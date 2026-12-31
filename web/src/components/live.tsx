"use client";
import { useMemo } from "react";
import type { Order, Table } from "@/lib/types";
import { eatDayStart, fmtAge, fmtTime } from "@/lib/client";
import { formatTzs, METHOD_LABEL } from "@/lib/money";
import { itemCount, MethodBadges, plural, StatusBadge, TYPE_LABEL } from "./order-bits";
import { DeskCard } from "./desk-card";
import { MoneyCard } from "./money-card";
import { PulseCard } from "./pulse-card";
import { orderTableName, staffName, useNow, useStore } from "./store";
import { Badge, Card, cx, Empty, Loading, PageHeader } from "./ui";

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card>
      <p className="text-sm text-signal">{label}</p>
      <p className="tnum mt-1 text-2xl font-semibold text-mist">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-signal">{sub}</p>}
    </Card>
  );
}

type TableState = "free" | "occupied" | "billing";
function tableState(orders: Order[]): TableState {
  if (orders.some((o) => o.status === "billing")) return "billing";
  return orders.length ? "occupied" : "free";
}
const TILE: Record<TableState, string> = {
  free: "border-line bg-surface text-signal",
  occupied: "border-teal/50 bg-teal/10 text-mist",
  billing: "border-warn/60 bg-warn/10 text-mist",
};

function Floor({ tables, open }: { tables: Table[]; open: Order[] }) {
  const s = useStore();
  const zones = useMemo(() => {
    const m = new Map<string, Table[]>();
    for (const t of tables.filter((t) => t.active)) m.set(t.zone ?? "", [...(m.get(t.zone ?? "") ?? []), t]);
    return [...m.entries()];
  }, [tables]);
  if (!zones.length) return <Empty>No tables yet. Add them under Tables.</Empty>;
  return (
    <div className="space-y-4">
      {zones.map(([zone, ts]) => (
        <div key={zone}>
          {zone && <h3 className="mb-2 text-sm font-medium text-signal">{zone}</h3>}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {ts.map((t) => {
              const os = open.filter((o) => o.tableId === t.id);
              const st = tableState(os);
              const total = os.reduce((n, o) => n + o.total, 0);
              return (
                <li key={t.id} className={cx("min-h-28 rounded-2xl border p-3", TILE[st])}>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-lg font-semibold">{t.name}</span>
                    <Badge tone={st === "free" ? "neutral" : st === "billing" ? "warn" : "teal"}>{st === "free" ? "Free" : st === "billing" ? "Billing" : "Occupied"}</Badge>
                  </div>
                  <p className="text-xs text-signal">{t.seats} seats</p>
                  {st !== "free" && (
                    <div className="mt-2">
                      <p className="tnum font-semibold">{formatTzs(total)}</p>
                      <p className="truncate text-xs text-signal">
                        {staffName(s.staff, os[0].staffId)}{os.length > 1 ? ` · ${os.length} checks` : ""}
                      </p>
                    </div>
                  )}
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
  const restaurant = s.business.vertical === "restaurant";
  return (
    <>
      <PageHeader title="Live" sub="Today, Africa/Dar es Salaam time" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Gross sales" value={formatTzs(view.gross)} />
        <Kpi label="Paid orders" value={String(view.n)} />
        <Kpi label={`VAT (${s.business.vatRatePercent}%)`} value={formatTzs(view.vat)} sub="included in gross" />
        <Kpi label="Average ticket" value={formatTzs(view.avg)} />
      </div>

      <DeskCard />
      <MoneyCard />
      <PulseCard />

      {restaurant && (
        <section className="mt-8" aria-labelledby="floor">
          <h2 id="floor" className="mb-3 text-lg font-semibold">Floor</h2>
          <Floor tables={s.tables} open={view.open} />
        </section>
      )}

      <section className="mt-8" aria-labelledby="open-orders">
        <h2 id="open-orders" className="mb-3 text-lg font-semibold">Open orders <span className="text-signal">({view.open.length})</span></h2>
        {view.open.length === 0 ? (
          <Empty>No open orders right now.</Empty>
        ) : (
          <ul className="space-y-2">
            {view.open.map((o) => {
              const table = orderTableName(s.tables, o);
              return (
                <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-line bg-surface px-4 py-3">
                  <span className="tnum order-1 w-14 font-semibold">#{o.number}</span>
                  <span className="order-2 flex flex-wrap items-center gap-1 sm:order-4"><MethodBadges order={o} /><StatusBadge status={o.status} /></span>
                  <span className="tnum order-3 ml-auto font-semibold sm:ml-0">{formatTzs(o.total)}</span>
                  <span className="order-4 basis-full truncate text-sm text-signal sm:order-2 sm:basis-0 sm:flex-1">
                    {table ?? TYPE_LABEL[o.type]} · {staffName(s.staff, o.staffId)} · {plural(itemCount(o), "item")} · {fmtAge(now - o.createdAt)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="mt-8" aria-labelledby="paid-today">
        <h2 id="paid-today" className="mb-3 text-lg font-semibold">Payments today</h2>
        {view.recent.length === 0 ? <Empty>No payments yet today.</Empty> : (
          <>
            <ul className="mb-3 flex flex-wrap gap-2">
              {view.byMethod.map(([m, v]) => (
                <li key={m} className="rounded-xl border border-line bg-surface px-3 py-2 text-sm"><span className="text-signal">{METHOD_LABEL[m] ?? m}</span> <span className="tnum ml-1 font-semibold">{formatTzs(v)}</span></li>
              ))}
            </ul>
            <ul className="space-y-2">
              {view.recent.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-line bg-surface px-4 py-3">
                  <span className="tnum w-14 font-semibold">#{o.number}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-signal">{orderTableName(s.tables, o) ?? TYPE_LABEL[o.type]} · {staffName(s.staff, o.staffId)} · {fmtTime(o.closedAt ?? o.updatedAt)}</span>
                  <MethodBadges order={o} />
                  <span className="tnum font-semibold">{formatTzs(o.total)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
