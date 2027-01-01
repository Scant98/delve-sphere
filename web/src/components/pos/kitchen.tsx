"use client";
import { useEffect } from "react";
import { FLOW, onBoard } from "@/lib/pos/ops";
import type { ItemStatus, Order, OrderItem } from "@/lib/types";
import { useNewTicketAlert } from "../kitchen-sound";
import { useNow } from "../store";
import { Button, cx } from "../ui";
import { BIG, engine, State, useAge, usePos, useRun, useT, useTitle } from "./kit";

const COLS = ["new", "preparing", "ready"] as const;
const WARN = 10 * 60_000, LATE = 20 * 60_000;

/** Tickets by step, the longest wait first. The screen stays on while this is open. */
export function Kitchen() {
  const t = useT(), v = usePos(), run = useRun(), age = useAge(), title = useTitle(), now = useNow() + v.skew;
  const live = v.orders.map((o) => ({ o, all: onBoard(o, now) }));
  const alert = useNewTicketAlert(v.conn === "live", live.flatMap((x) => x.all.filter((i) => i.status === "new").map((i) => i.id)).sort());
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, off = false;
    const hold = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((l) => { if (off) void l.release(); else lock = l; }).catch(() => { /* battery saver */ }); };
    hold(); document.addEventListener("visibilitychange", hold);
    return () => { off = true; document.removeEventListener("visibilitychange", hold); void lock?.release(); };
  }, []);
  const tickets = (s: ItemStatus) => live.map(({ o, all }) => { const items = all.filter((i) => i.status === s); return { o, items, since: Math.min(...items.map((i) => i.sentAt ?? o.updatedAt)) }; })
    .filter((x) => x.items.length).sort((a, b) => a.since - b.since);
  const move = (o: Order, l: OrderItem[]) => run(() => l.forEach((i) => engine().status(o.id, i.id, FLOW[FLOW.indexOf(i.status) + 1])));
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-2"><h1 className="text-[1.75rem] leading-tight font-medium tracking-tight">{t("module_kitchen")}</h1><Button className="min-h-12 text-left" aria-pressed={alert.sound} onClick={alert.toggle}>{t(alert.sound ? "kitchen_sound_on" : "kitchen_sound_off")}</Button></div>
      <div className="grid items-start gap-x-4 gap-y-7 min-[700px]:grid-cols-3">
        {COLS.map((s) => {
          const list = tickets(s);
          return (
            <section key={s} className="min-w-0">
              <h2 className="mb-2.5 flex items-baseline gap-2 text-xl font-medium">{t(`kitchen_col_${s}`)}<span className="tnum text-signal">{list.reduce((n, x) => n + x.items.length, 0)}</span></h2>
              {!list.length && <p className="rounded-2xl bg-raised px-4 py-6 text-center text-signal">{t(`kitchen_empty_${s}`)}</p>}
              <ul className="space-y-3">{list.map(({ o, items, since }) => {
                const ms = now - since, done = s === "ready";
                return (
                  <li key={o.id} className="card p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3"><p className="max-w-full text-2xl leading-tight font-semibold break-words">{title(o, v.tables.find((x) => x.id === o.tableId)?.name)} <span className="text-lg font-medium text-signal">{t("order_short", o.number || "–")}</span></p>
                      <State className={cx("tnum text-lg whitespace-nowrap", done ? "text-signal" : ms > LATE ? "text-crit" : ms > WARN ? "text-warn" : "text-signal")}>{age(ms)}</State></div>
                    {o.customerName && <p className="text-signal">{o.customerName}</p>}
                    {o.note && <p className="text-lg font-medium text-warn">{t("ticket_order_note", o.note)}</p>}
                    <ul className="my-3 divide-y divide-line">{items.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-3 py-2"><div className="min-w-0"><p className="text-xl leading-snug font-medium break-words"><span className="tnum font-semibold text-teal-hi">{i.qty}×</span> {i.name}</p>{i.note && <p className="text-lg leading-snug font-semibold text-warn">{i.note}</p>}</div>
                        {!done && items.length > 1 && <Button className="min-h-13 shrink-0" onClick={() => move(o, [i])} aria-label={`${t(s === "new" ? "action_start" : "action_ready")}: ${i.name}`}>{t(s === "new" ? "action_start" : "action_ready")}</Button>}</li>
                    ))}</ul>
                    {done ? <State className="text-teal-hi">{t("ticket_waiting_waiter")}</State>
                      : <Button variant="primary" className={cx(BIG, "text-lg")} onClick={() => move(o, items)}>{t(items.length > 1 ? (s === "new" ? "action_start_all" : "action_all_ready") : s === "new" ? "action_start" : "action_ready")}</Button>}
                  </li>
                );
              })}</ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
