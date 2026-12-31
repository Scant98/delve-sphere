"use client";
import { useEffect } from "react";
import { FLOW, onBoard } from "@/lib/pos/ops";
import type { ItemStatus, Order, OrderItem } from "@/lib/types";
import { useNewTicketAlert } from "../kitchen-sound";
import { useNow } from "../store";
import { Button, cx } from "../ui";
import { DishThumb } from "../dish";
import { DelayButton, PromiseMark } from "./pulse";
import { BIG, engine, Note, tag, useAge, usePos, useRun, useT, useTitle } from "./kit";

const COLS = ["new", "preparing", "ready"] as const;
const WARN = 10 * 60_000, LATE = 20 * 60_000;

/** Tickets by step, the longest wait first. The screen stays on while this is open. */
export function Kitchen() {
  const t = useT(), v = usePos(), run = useRun(), age = useAge(), title = useTitle(), now = useNow() + v.skew;
  const live = v.orders.map((o) => ({ o, all: onBoard(o, now) }));
  useEffect(() => { engine().kitchen(true); return () => engine().kitchen(false); }, []);   // what arrives here has reached the kitchen
  const alert = useNewTicketAlert(v.conn === "live" || v.local === "live", live.flatMap((x) => x.all.filter((i) => i.status === "new").map((i) => i.id)).sort());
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
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
      <div className="flex flex-wrap gap-2"><Button className="mb-3 min-h-12" aria-pressed={alert.sound} onClick={alert.toggle}>{t(alert.sound ? "kitchen_sound_on" : "kitchen_sound_off")}</Button><DelayButton /></div>
      <div className="grid items-start gap-3 min-[700px]:grid-cols-3">
        {COLS.map((s) => {
          const list = tickets(s);
          return (
            <section key={s} className="rounded-2xl bg-surface p-3">
              <h2 className={cx("mb-2 flex justify-between text-lg font-semibold", s === "new" ? "text-warn" : s === "preparing" ? "text-teal-hi" : "text-mist")}>{t(`kitchen_col_${s}`)}<span className="tnum text-signal">{list.reduce((n, x) => n + x.items.length, 0)}</span></h2>
              {!list.length && <Note>{t(`kitchen_empty_${s}`)}</Note>}
              <ul className="space-y-3">{list.map(({ o, items, since }) => {
                const ms = now - since, late = s !== "ready" && ms > LATE;
                return (
                  <li key={o.id} className={cx("rounded-2xl border bg-abyss p-3", late ? "border-crit" : "border-line")}>
                    <div className="flex items-start justify-between gap-2"><p className="text-xl font-semibold">{title(o, v.tables.find((x) => x.id === o.tableId)?.name)} <span className="text-base text-signal">{t("order_short", tag(o))}</span></p>
                      <span className={cx("tnum text-sm font-semibold whitespace-nowrap", late ? "text-crit" : s !== "ready" && ms > WARN ? "text-warn" : "text-signal")}>{age(ms)}</span></div>
                    {s !== "ready" && <PromiseMark o={o} now={now} />}
                    {!o.number && <p className="text-sm font-medium text-warn">{t("tr_ticket")}</p>}
                    {o.customerName && <p className="text-sm text-signal">{o.customerName}</p>}
                    {o.note && <p className="text-warn">{t("ticket_order_note", o.note)}</p>}
                    <ul className="@container my-2 divide-y divide-line">{items.map((i) => (
                      <li key={i.id} className="flex items-center justify-between gap-2 py-1.5"><DishThumb line={i} among={items} className="hidden size-12 @min-[17rem]:block" /><div className="min-w-0 flex-1"><p className="text-lg leading-snug font-medium"><span className="tnum text-teal-hi">{i.qty}×</span> {i.name}</p>{i.note && <p className="font-medium text-warn">{i.note}</p>}</div>
                        {s !== "ready" && items.length > 1 && <Button className="min-h-12" onClick={() => move(o, [i])} aria-label={`${t(s === "new" ? "action_start" : "action_ready")}: ${i.name}`}>{t(s === "new" ? "action_start" : "action_ready")}</Button>}</li>
                    ))}</ul>
                    {s === "ready" ? <p className="text-sm text-signal">{t("ticket_waiting_waiter")}</p>
                      : <Button variant="primary" className={BIG} onClick={() => move(o, items)}>{t(items.length > 1 ? (s === "new" ? "action_start_all" : "action_all_ready") : s === "new" ? "action_start" : "action_ready")}</Button>}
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
