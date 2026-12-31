"use client";
import { useState } from "react";
import type { ItemStatus, Order, OrderItem } from "@/lib/types";
import { api, errMsg, fmtAge } from "@/lib/client";
import { onBoard } from "@/lib/pos/ops";
import { useNewTicketAlert } from "./kitchen-sound";
import { orderTableName, useNow, useStore } from "./store";
import { Button, cx, Empty, Loading, Notice, PageHeader } from "./ui";
import { TYPE_LABEL } from "./order-bits";

type Col = "new" | "preparing" | "ready";
const COLS: { id: Col; title: string; next: ItemStatus; action: string; head: string }[] = [
  { id: "new", title: "New", next: "preparing", action: "Start", head: "text-warn" },
  { id: "preparing", title: "Preparing", next: "ready", action: "Ready", head: "text-teal-hi" },
  { id: "ready", title: "Ready", next: "served", action: "Served", head: "text-mist" },
];

interface Ticket { order: Order; items: OrderItem[]; since: number }

export function KitchenView() {
  const s = useStore();
  const now = useNow(15000);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [err, setErr] = useState<string | null>(null);

  async function advance(order: Order, items: OrderItem[], next: ItemStatus) {
    setErr(null);
    setBusy((b) => new Set([...b, ...items.map((i) => i.id)]));
    try {
      for (const i of items) await api(`/orders/${order.id}/items/${i.id}/status`, { method: "POST", body: { status: next } });
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy((b) => { const n = new Set(b); items.forEach((i) => n.delete(i.id)); return n; });
    }
  }

  const live = s.orders.map((order) => ({ order, all: onBoard(order, now || order.updatedAt) }));
  const alert = useNewTicketAlert(s.ready, live.flatMap((o) => o.all.filter((i) => i.status === "new").map((i) => i.id)).sort());

  if (!now) return <Loading />;
  const tickets = (col: Col): Ticket[] =>
    live
      .map(({ order, all }) => {
        const items = all.filter((i) => i.status === col);
        return { order, items, since: Math.min(...items.map((i) => i.sentAt ?? order.updatedAt)) };
      })
      .filter((t) => t.items.length > 0)
      .sort((a, b) => a.since - b.since);

  if (s.business && s.business.kitchenScreen === false) return (
    <>
      <PageHeader title="Kitchen" sub="" />
      <p className="text-signal">The kitchen screen is off. The kitchen rings the bell and the waiter marks food served. The owner can change this in Settings.</p>
    </>
  );
  return (
    <>
      <PageHeader title="Kitchen" sub="Items sent to the kitchen, oldest first" actions={
        <Button small onClick={alert.toggle} aria-pressed={alert.sound} title="Play a sound when a new ticket arrives">{alert.sound ? "Sound on" : "Sound off"}</Button>
      } />
      {err && <div className="mb-4"><Notice tone="crit">{err}</Notice></div>}
      <div className="grid gap-4 lg:grid-cols-3">
        {COLS.map((c) => {
          const ts = tickets(c.id);
          return (
            <section key={c.id} aria-labelledby={`col-${c.id}`} className="rounded-2xl bg-surface/60 p-3">
              <h2 id={`col-${c.id}`} className={cx("mb-3 flex items-center justify-between px-1 text-lg font-semibold", c.head)}>
                {c.title}
                <span className="rounded-full bg-raised px-2.5 py-0.5 text-sm text-signal">{ts.reduce((n, t) => n + t.items.length, 0)}</span>
              </h2>
              {ts.length === 0 ? (
                <Empty>Nothing here</Empty>
              ) : (
                <ul className="space-y-3">
                  {ts.map((t) => {
                    const age = now - t.since;
                    const late = c.id !== "ready" && age > 20 * 60_000;
                    const table = orderTableName(s.tables, t.order);
                    return (
                      <li key={t.order.id} className={cx("rounded-2xl border bg-surface p-3", late ? "border-crit/60" : "border-line")}>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <p className="font-semibold">#{t.order.number} · {table ?? TYPE_LABEL[t.order.type]}</p>
                          <span className={cx("tnum text-sm font-medium", late ? "text-crit" : age > 10 * 60_000 && c.id !== "ready" ? "text-warn" : "text-signal")}>{fmtAge(age)}</span>
                        </div>
                        <ul className="divide-y divide-line">
                          {t.items.map((i) => (
                            <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                              <div className="min-w-0">
                                <p className="font-medium"><span className="tnum text-teal-hi">{i.qty}×</span> {i.name}</p>
                                {i.note && <p className="text-sm text-warn">{i.note}</p>}
                              </div>
                              <Button small variant={c.id === "ready" ? "secondary" : "primary"} busy={busy.has(i.id)} onClick={() => advance(t.order, [i], c.next)} aria-label={`${c.action}: ${i.qty} ${i.name}, order ${t.order.number}`}>
                                {c.action}
                              </Button>
                            </li>
                          ))}
                        </ul>
                        {t.items.length > 1 && (
                          <Button small className="mt-2 w-full" onClick={() => advance(t.order, t.items, c.next)} disabled={t.items.some((i) => busy.has(i.id))}>
                            {c.action} all
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
