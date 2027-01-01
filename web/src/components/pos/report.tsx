"use client";
// The cashier's day: what was sold, how it was paid, by whom, and which shifts were closed. The server adds it up, the same as the back office's Reports.
import { useState, type ReactNode } from "react";
import { eatDate, eatDateToMs, fmtTime } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import type { ShiftClose, TillReport } from "@/lib/types";
import { useNow } from "../store";
import { cx } from "../ui";
import { Icon, Note, Tzs, useLang, useMethodName, usePos, useT } from "./kit";
import { Differences, Loaded, useFresh } from "./shift";

const PAGE = "mx-auto w-full max-w-5xl space-y-5 px-4 pt-4 pb-8", TITLE = "text-[1.75rem] leading-tight font-medium tracking-tight";
const Box = ({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) => <section className="card p-4"><h2 className="text-lg font-medium">{title}</h2>{hint && <p className="text-sm text-signal">{hint}</p>}<ul className="mt-2 divide-y divide-line">{children}</ul></section>;
const Line = ({ name, note, n }: { name: string; note?: string; n: number }) => <li className="flex items-baseline justify-between gap-3 py-2.5"><span className="min-w-0 break-words"><span className="font-medium">{name}</span>{note && <span className="text-sm text-signal"> · {note}</span>}</span><span className="tnum font-semibold whitespace-nowrap">{formatTzs(n)}</span></li>;

export function Report() {
  const t = useT(), v = usePos(), lang = useLang(), today = eatDate(useNow() + v.skew), [picked, setDay] = useState<string | null>(null), day = picked ?? today;
  const r = useFresh<TillReport>(`/reports/till?day=${day}`);
  // An earlier day stays chosen; going forward to today follows the clock again.
  const move = (by: number) => { const d = eatDate(eatDateToMs(day) + by * 86_400_000); setDay(d >= today ? null : d); };
  const name = new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === "sw" ? "sw-TZ" : "en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  const step = (icon: "back" | "next", label: string, by: number, off?: boolean) => <button type="button" aria-label={t(label)} disabled={off} onClick={() => move(by)} className="grid size-12 place-items-center rounded-xl bg-raised transition active:bg-tint disabled:opacity-40"><Icon d={icon} /></button>;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><div className={PAGE}>
      <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><h1 className={TITLE}>{t("tab_report")}</h1><p className="text-signal">{day === today && `${t("tab_today")} · `}{name}</p></div>{step("back", "report_previous", -1)}{step("next", "report_next", 1, day >= today)}</div>
      <Loaded {...r}>{(d) => <Figures d={d} />}</Loaded>
    </div></div>
  );
}

function Figures({ d }: { d: TillReport }) {
  const t = useT(), nameOf = useMethodName(), money = Object.entries(d.byMethod).filter(([, n]) => n).sort((a, b) => b[1] - a[1]), left = Object.entries(d.unfinished);
  const tile = (label: string, n: number, note?: string, tone?: string) => <div className="p-4"><dt className="text-sm text-signal">{label}</dt><dd><Tzs n={n} className={cx("text-xl", tone)} />{note && <span className="block text-sm text-signal">{note}</span>}</dd></div>;
  return <>
    <div className="card overflow-hidden">
      <div className="accent-fill flex flex-wrap items-end justify-between gap-x-6 gap-y-1 p-5"><p><span className="block opacity-85">{t("report_sales")}</span><span className="tnum text-4xl font-semibold whitespace-nowrap"><span className="text-[0.5em] font-medium">TZS</span> {d.gross.toLocaleString("en-US")}</span></p><p className="text-lg">{t("bills_n", d.orders)}</p></div>
      <dl className="grid grid-cols-2 gap-x-2 min-[900px]:grid-cols-4">
        {tile(t("report_average"), d.orders ? Math.round(d.gross / d.orders) : 0)}{tile(t("summary_discounts"), d.discounts)}
        {tile(t("report_cancelled"), d.cancelled.total, t("bills_n", d.cancelled.orders), d.cancelled.orders ? "text-crit" : undefined)}{tile(t("report_open"), d.open.total, t("bills_n", d.open.orders), d.open.orders ? "text-warn" : undefined)}
      </dl>
    </div>
    {!d.orders && <Note>{t("report_none")}</Note>}
    <div className="grid items-start gap-4 *:min-w-0 min-[900px]:grid-cols-2">
      {(money.length > 0 || left.length > 0) && <Box title={t("report_money")} hint={t("report_money_hint")}>
        {money.map(([m, n]) => <li key={m} className="py-2.5"><p className="flex justify-between gap-3"><span className="min-w-0 font-medium break-words">{nameOf(m)}</span><span className="tnum font-semibold whitespace-nowrap">{formatTzs(n)}</span></p><div className="mt-1.5 flex items-center gap-3"><div className="h-2 flex-1 rounded-full bg-raised"><div className="h-2 rounded-full bg-teal" style={{ width: `${Math.max(2, (n / d.gross) * 100)}%` }} /></div><span className="tnum w-10 text-right text-sm text-signal">{Math.round((n / d.gross) * 100)}%</span></div></li>)}
        {left.length > 0 && <li className="py-2.5 text-sm text-warn">{t("report_unfinished", left.map(([m, n]) => `${nameOf(m)} ${formatTzs(n)}`).join(", "))}</li>}
      </Box>}
      {d.closes.length > 0 && <Box title={t("report_closes")}>{d.closes.map((c) => <Closed key={c.id} c={c} />)}</Box>}
      {d.byStaff.length > 0 && <Box title={t("report_staff")}>{d.byStaff.map((s) => <Line key={s.staffId} name={s.name} note={t("bills_n", s.orders)} n={s.gross} />)}</Box>}
      {d.topProducts.length > 0 && <Box title={t("report_items")}>{d.topProducts.map((p, i) => <Line key={p.productId ?? `typed-${i}`} name={`${p.qty.toLocaleString("en-US")}× ${p.name}`} n={p.amount} />)}</Box>}
    </div>
  </>;
}

const Closed = ({ c }: { c: ShiftClose }) => {
  const t = useT();
  return <li className="flex items-baseline justify-between gap-3 py-2.5"><span className="min-w-0"><span className="block font-medium break-words">{c.staffName}</span><span className="block text-sm text-signal">{t(`role_${c.kind}`)} · {c.since ? `${fmtTime(c.since)} – ` : ""}{fmtTime(c.at)}</span>{c.note && <span className="block text-sm break-words text-signal">{c.note}</span>}</span>
    <span className="text-right"><span className="tnum block font-semibold whitespace-nowrap">{formatTzs(c.total)}</span>{c.kind === "cashier" ? <Differences off={c.off} /> : c.status === "waiting" && <span className="text-sm text-warn">{t("shift_waiting")}</span>}</span></li>;
};
