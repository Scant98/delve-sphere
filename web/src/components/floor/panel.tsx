"use client";
import { formatTzs } from "@/lib/money";
import type { Business, Order, Staff, Table } from "@/lib/types";
import { itemCount } from "../order-bits";
import { useAge, useT } from "../pos/kit";
import { staffName } from "../store";
import { Button, cx } from "../ui";
import { StateIcon, type TableNow } from "./state";

const LINK = "inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 text-[15px] font-semibold transition-colors";
/** Links into the till: /pos opens with this table or order already chosen (components/pos/kit.tsx, followLink). */
const till = (q: Record<string, string>) => `/pos?${new URLSearchParams(q)}`;

export function TablePanel({ table, now, clock, staff, business, canSell, onClose }: { table: Table; now: TableNow; clock: number; staff: Staff[]; business: Business; canSell: boolean; onClose: () => void }) {
  const t = useT(), age = useAge(), many = now.orders.length > 1;
  const order = (o: Order) => (
    <section key={o.id} className={cx("space-y-3", many && "rounded-xl border border-line bg-surface p-3")}>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-semibold">{t("order_short", o.number)}{many && o.status === "billing" && <span className="ml-2 text-xs font-medium text-warn">{t("fp_billing")}</span>}</h3>
        <p className="tnum text-lg font-semibold">{formatTzs(o.total)}</p>
      </div>
      <p className="text-sm text-signal">{t("fp_items", itemCount(o))} · {o.staffName ?? staffName(staff, o.staffId)}{clock ? ` · ${age(clock - o.createdAt)}` : ""}</p>
      {canSell && (
        <div className="grid gap-2">
          {o.status === "billing" && business.modules.includes("counter") && <a href={till({ pay: o.id })} className={cx(LINK, "fp-metal")}>{t("fp_take_payment")}</a>}
          <a href={till({ order: o.id, table: table.id })} className={cx(LINK, o.status === "billing" ? "border border-line bg-surface text-mist hover:border-teal" : "fp-metal")}>{t("fp_open_order")}</a>
        </div>
      )}
    </section>
  );
  return (
    <div className="space-y-4" role="region" aria-label={t("fp_details", table.name)}>
      <header className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold">{t("fp_details", table.name)}</h2>
          <p className="mt-0.5 text-sm text-signal">{t("seats", table.seats)}{table.zone ? ` · ${table.zone}` : ""}</p>
        </div>
        <Button variant="ghost" className="-mt-1 -mr-1 w-11 px-0" onClick={onClose} aria-label={t("fp_close")}>✕</Button>
      </header>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm font-medium">
        <span className={cx("inline-flex items-center gap-1.5", now.status === "billing" ? "text-warn" : now.status === "occupied" ? "text-teal-hi" : "text-signal")}><StateIcon is={now.status} />{t(`fp_${now.status}`)}</span>
        {now.ready > 0 && <span className="inline-flex items-center gap-1.5 text-teal-hi"><StateIcon is="ready" />{t("badge_ready", now.ready)}</span>}
      </p>
      {now.orders.length === 0 ? <>
        {canSell ? <a href={till({ table: table.id })} className={cx(LINK, "fp-metal")}>{t("fp_start")}</a> : <p className="text-sm text-signal">{t("fp_no_checks")}</p>}
      </> : <>
        {many && <p className="tnum text-sm text-signal">{t("checks", now.orders.length)} · {formatTzs(now.total)}</p>}
        {now.orders.map(order)}
        {canSell && <a href={till({ table: table.id, new: "1" })} className={cx(LINK, "min-h-11 text-sm text-teal-hi hover:bg-raised")}>{t("fp_add_check")}</a>}
      </>}
      {!canSell && <p className="text-xs text-signal">{t("fp_view_only")}</p>}
    </div>
  );
}
