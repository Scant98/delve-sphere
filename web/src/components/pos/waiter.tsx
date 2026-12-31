"use client";
import { useState } from "react";
import { formatTzs, vatOf } from "@/lib/money";
import { cart, drafts, isClosed, isManager, type CartLine } from "@/lib/pos/ops";
import type { Order, OrderType, Table } from "@/lib/types";
import "../white.css";
import "../floor/floor.css";
import { arrange, markToPlaced } from "@/lib/floor";
import { FloorCanvas } from "../floor/canvas";
import { tablesNow } from "../floor/state";
import { useNow } from "../store";
import { Badge, Button, cx, Modal } from "../ui";
import { uuid } from "@/lib/client";
import { Composer } from "./composer";
import { Ask, BIG, engine, Icon, IconButton, INPUT, Note, useAge, useKept, usePos, useRun, useT, tag } from "./kit";
import { GuestLink } from "./chat";
import { LogProblem } from "./desk";
import { PulseAlert, PulseLine, Quote } from "./pulse";
import { TrailSteps } from "./trail";

interface At { orderId?: string; tableId?: string; type: OrderType }
const readyIn = (o: Order) => o.items.filter((i) => !i.voided && i.status === "ready").length;
const live = (o: Order) => !isClosed(o);

/** Tables by zone, and one order at a time. A new order exists only once it is sent, so going back never leaves empty orders. */
export function Waiter() {
  const t = useT(), v = usePos(), [at, setAt] = useKept<At | null>("at", null), [lines, setLines] = useKept<CartLine[]>("order", []), [name, setName] = useKept("customer", "");
  const [pick, setPick] = useState<Table | null>(null), [leaving, setLeaving] = useState(false);
  const go = (n: At | null) => { setLines([]); setName(""); setAt(n); setPick(null); };
  const leave = () => (at && !at.orderId && lines.length ? setLeaving(true) : go(null));
  const checks = pick ? v.orders.filter((o) => live(o) && o.tableId === pick.id).sort((a, b) => a.createdAt - b.createdAt) : [];
  return (
    <>
      {at ? <OrderPage at={at} setAt={setAt} lines={lines} setLines={setLines} name={name} setName={setName} onBack={leave} onDone={() => go(null)} onAnother={() => go({ tableId: at.tableId, type: "dine_in" })} />
        : <Floor onTable={(x, open) => (open.length === 0 ? go({ tableId: x.id, type: "dine_in" }) : open.length === 1 ? go({ orderId: open[0].id, tableId: x.id, type: "dine_in" }) : setPick(x))} onOrder={(o) => go({ orderId: o.id, tableId: o.tableId, type: o.type })} onTakeaway={() => go({ type: "takeaway" })} />}
      {pick && (
        <Modal title={t("table_checks_title", pick.name)} onClose={() => setPick(null)}>
          <ul className="mb-3 space-y-2">{checks.map((o) => (
            <li key={o.id}><button type="button" onClick={() => go({ orderId: o.id, tableId: pick.id, type: "dine_in" })} className="flex min-h-16 w-full items-center justify-between rounded-xl border border-line bg-raised px-4 text-left">
              <span><span className="font-semibold">{t("order_short", tag(o))}</span><span className="block text-sm text-signal">{t(o.status === "billing" ? "table_billing" : "table_occupied")}</span></span><span className="tnum font-semibold">{formatTzs(o.total)}</span></button></li>
          ))}</ul>
          <Button className={BIG} onClick={() => go({ tableId: pick.id, type: "dine_in" })}>{t("action_another_check")}</Button>
        </Modal>
      )}
      {leaving && <Ask title={t("discard_cart_title")} text={t("discard_cart_text")} action={t("action_discard")} onYes={() => go(null)} onClose={() => setLeaving(false)} />}
    </>
  );
}

function Floor({ onTable, onOrder, onTakeaway }: { onTable: (t: Table, open: Order[]) => void; onOrder: (o: Order) => void; onTakeaway: () => void }) {
  const t = useT(), v = usePos(), age = useAge(), now = useNow() + v.skew, open = v.orders.filter(live), [view, setView] = useKept<"plan" | "cards">("floor_view", "plan"), [area, setArea] = useState<string | null>(null);
  const tables = v.tables.filter((x) => x.active || open.some((o) => o.tableId === x.id)), zones = [...new Set(tables.map((x) => x.zone || ""))].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  const loose = open.filter((o) => !o.tableId && o.type === "takeaway" && !o.delivery).sort((a, b) => a.createdAt - b.createdAt);
  const ready = [...tables.filter((x) => open.some((o) => o.tableId === x.id && readyIn(o))).map((x) => x.name), ...loose.filter(readyIn).map((o) => t("order_short", tag(o)))];
  const card = (key: string, title: string, sub: string | null, list: Order[], onClick: () => void) => {
    const billing = list.some((o) => o.status === "billing"), n = list.reduce((k, o) => k + readyIn(o), 0);
    return (
      <li key={key}>
        <button type="button" onClick={onClick} className={cx("flex h-full min-h-32 w-full touch-manipulation flex-col gap-0.5 rounded-2xl border p-3.5 text-left transition-colors active:brightness-125", !list.length ? "border-line bg-surface" : billing ? "border-warn bg-warn/15" : "border-teal bg-teal/15")}>
          <span className="flex w-full items-start justify-between gap-1"><span className="text-xl font-semibold">{title}</span>{n > 0 && <span className="rounded-full bg-teal px-2 py-0.5 text-xs font-semibold text-on-accent">{t("badge_ready", n)}</span>}</span>
          {sub && <span className="truncate text-sm text-signal">{sub}</span>}
          <span className={cx("text-sm font-medium", !list.length ? "text-signal" : billing ? "text-warn" : "text-teal-hi")}>{t(!list.length ? "table_free" : billing ? "table_billing" : "table_occupied")}</span>
          {list.length > 0 && <><span className="tnum mt-auto font-semibold">{formatTzs(list.reduce((k, o) => k + o.total, 0))}</span>
            <span className="text-xs text-signal">{age(now - Math.min(...list.map((o) => o.createdAt)))}{list.length > 1 && ` · ${t("checks", list.length)}`}</span></>}
        </button>
      </li>
    );
  };
  // The plan needs a room somebody has laid out; without one the cards are clearer.
  const drawn = tables.some((x) => x.x != null), plan = drawn && view === "plan", at = area !== null && zones.includes(area) ? area : zones[0] ?? "", marks = (v.business?.floor ?? []).map(markToPlaced);
  const room = plan ? [...arrange(tables.filter((x) => (x.zone || "") === at), marks.filter((m) => (m.zone || "") === at)), ...marks.filter((m) => (m.zone || "") === at)] : [];
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(9.25rem,1fr))] gap-2.5";
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto max-w-7xl space-y-3 px-3 pt-3 pb-8">
        <div className="flex items-center justify-between gap-3"><h1 className="text-2xl font-semibold">{t("floor_title")}</h1>{drawn && <Button className="mr-auto min-h-12" onClick={() => setView(plan ? "cards" : "plan")}>{t(plan ? "fp_list" : "fp_plan")}</Button>}<Button className="min-h-12" onClick={onTakeaway}><Icon d="plus" className="size-5" />{t("action_new_takeaway")}</Button></div>
        {ready.length > 0 && <p role="status" className="rounded-xl bg-teal px-4 py-3 font-semibold text-on-accent">{t("floor_ready_banner", ready.join(", "))}</p>}
        <PulseAlert onOpen={onOrder} />
        {!tables.length && !loose.length && <Note>{t("floor_no_tables")}</Note>}
        {plan && (
          <section className="white overflow-hidden rounded-2xl border border-line" aria-label={t("fp_plan")}>
            {zones.length > 1 && <div role="tablist" aria-label={t("fp_areas")} className="flex overflow-x-auto border-b border-line p-1.5">{zones.map((z) => { const n = tables.filter((x) => (x.zone || "") === z); return <button key={z} type="button" role="tab" aria-selected={z === at} onClick={() => setArea(z)} className={cx("inline-flex min-h-12 items-center gap-2 rounded-xl px-4 font-medium whitespace-nowrap", z === at ? "fp-metal" : "text-signal")}>{z || t("zone_other")}<span className="tnum font-normal">{n.filter((x) => open.some((o) => o.tableId === x.id)).length}/{n.length}</span></button>; })}</div>}
            <div className="h-[max(22rem,calc(100dvh-17rem))]"><FloorCanvas key={at} tables={room} now={tablesNow(room, open)} clock={now} label={t("fp_plan_label", at || t("zone_other"))} stale={v.conn === "offline"} selected={null} onSelect={(id) => { const x = tables.find((y) => y.id === id); if (x) onTable(x, open.filter((o) => o.tableId === x.id)); }} /></div>
          </section>
        )}
        {!plan && zones.map((z) => (
          <section key={z}><h2 className="mb-2 font-medium text-signal">{z || t("zone_other")}</h2>
            <ul className={grid}>{tables.filter((x) => (x.zone || "") === z).map((x) => { const l = open.filter((o) => o.tableId === x.id); return card(x.id, x.name, x.seats ? t("seats", x.seats) : null, l, () => onTable(x, l)); })}</ul></section>
        ))}
        {loose.length > 0 && <section><h2 className="mb-2 font-medium text-signal">{t("zone_takeaway")}</h2><ul className={grid}>{loose.map((o) => card(o.id, t("order_short", tag(o)), o.customerName ?? null, [o], () => onOrder(o)))}</ul></section>}
      </div>
    </div>
  );
}

function OrderPage({ at, setAt, lines, setLines, name, setName, onBack, onDone, onAnother }: {
  at: At; setAt: (a: At) => void; lines: CartLine[]; setLines: (l: CartLine[]) => void; name: string; setName: (s: string) => void; onBack: () => void; onDone: () => void; onAnother: () => void;
}) {
  const t = useT(), v = usePos(), run = useRun(), e = engine(), [billing, setBilling] = useState(false);
  const o = at.orderId ? v.orders.find((x) => x.id === at.orderId) : undefined, table = v.tables.find((x) => x.id === (at.tableId ?? o?.tableId))?.name;
  if (at.orderId && !o) return <div className="grid flex-1 content-center justify-items-center gap-3"><Note>{t("order_not_found")}</Note><Button className="min-h-12" onClick={onBack}>{t("back_to_tables")}</Button></div>;
  const items = o ? o.items.filter((i) => !i.voided) : cart.lines(lines, v.products), total = items.reduce((n, i) => n + i.unitPrice * i.qty, 0);
  const totals = o ?? { total, subtotal: total, discount: 0, vat: vatOf(total, v.business!.vatRatePercent) };
  const closed = !!o && isClosed(o), waiting = o ? drafts(o).length : items.length, sent = !!o && items.some((i) => i.status !== "draft");
  const send = () => run(() => {
    let id = at.orderId;
    if (!id) {
      id = e.create({ type: at.type, tableId: at.tableId, customerName: name, items });
      // The order exists from here: if sending is refused, the next try uses this order and never makes a second one.
      setAt({ ...at, orderId: id }); setLines([]);
    }
    e.sendToKitchen(id); onDone();
  }, v.conn === "offline" && v.local !== "live" ? "tr_later" : "sent_to_kitchen");
  return (
    <>
      <div className="mx-auto flex w-full max-w-7xl items-center gap-1 px-1 pt-1">
        <IconButton icon="back" label={t("back_to_tables")} onClick={onBack} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold">{at.type === "dine_in" ? t("table_title", table ?? "?") : t("takeaway")} · {o ? t("order_short", tag(o)) : t("order_new")}</h1>
          {o && !o.number && !v.trails[o.id] && !v.waits[o.id] && <p className="truncate text-xs text-warn">{t("pending_sync")}</p>}
        </div>
        {o && at.type === "takeaway" && <GuestLink o={o} />}
        {o?.status === "billing" && <Badge tone="warn">{t("table_billing")}</Badge>}
        {at.type === "dine_in" && o && !closed && <Button variant="ghost" className="min-h-12 text-teal-hi" onClick={onAnother}>{t("action_another_check")}</Button>}
        {o && <LogProblem o={o} small />}
      </div>
      {o && (v.trails[o.id] || v.waits[o.id]) && <div className="mx-auto w-full max-w-7xl px-3 pb-2"><TrailSteps o={o} /></div>}
      {o && v.business!.pulse && (o.promise || o.items.some((i) => i.sentAt && !i.voided)) && <div className="mx-auto w-full max-w-7xl px-3 pb-2 empty:hidden"><PulseLine key={o.promise?.at} o={o} /></div>}
      <Composer
        key={at.orderId ?? "new"} lines={items} totals={totals} canVoidSent={isManager(v.me!.role) && !closed} startOnCart={!!at.orderId} locked={closed}
        actions={{
          add: (p) => (at.orderId ? run(() => e.add(at.orderId!, p.id)) : setLines(cart.add(lines, p.id, uuid()))),
          qty: (i, n) => (at.orderId ? run(() => e.update(at.orderId!, i.id, n < 1 ? { voided: true } : { qty: Math.min(999, n) })) : setLines(cart.qty(lines, i.id, n))),
          remove: (i) => (at.orderId ? run(() => e.update(at.orderId!, i.id, { voided: true })) : setLines(cart.qty(lines, i.id, 0))),
          note: (i, n) => (at.orderId ? run(() => e.update(at.orderId!, i.id, { note: n })) : setLines(cart.note(lines, i.id, n))),
          serve: closed ? undefined : (l) => run(() => l.forEach((i) => e.status(at.orderId!, i.id, "served"))),
        }}
        header={!o && at.type === "takeaway" ? <input value={name} onChange={(x) => setName(x.target.value)} maxLength={100} placeholder={t("customer_name_optional")} aria-label={t("customer_name_optional")} className={cx(INPUT, "mb-2")} />
          : o?.customerName && <p className="mb-1 font-medium">{o.customerName}</p>}
        footer={closed ? <p className="text-signal">{t(o!.status === "paid" ? "order_is_paid" : "order_is_void")}</p> : <>
          <Quote o={o} items={o ? drafts(o) : items} />
          <Button variant="primary" className={BIG} disabled={!waiting} onClick={send}>{t("action_send_kitchen")}{waiting > 0 && ` (${waiting})`}</Button>
          {o && (o.status === "billing" ? <p className="text-sm font-medium text-warn">{t("bill_waiting")}</p> : <>
            <Button className={BIG} disabled={!sent || waiting > 0} onClick={() => setBilling(true)}>{t("action_request_bill")}</Button>
            {waiting > 0 && sent && <p className="text-xs text-signal">{t("send_before_bill")}</p>}</>)}
        </>}
      />
      {billing && (
        <Modal title={t("confirm_bill_title")} onClose={() => setBilling(false)}>
          <p className="mb-5 text-signal">{t("confirm_bill_text", table ?? t("takeaway"))}</p>
          <div className="grid grid-cols-2 gap-2"><Button className="min-h-12" onClick={() => setBilling(false)}>{t("action_cancel")}</Button><Button variant="primary" className="min-h-12" onClick={() => { setBilling(false); if (run(() => e.bill(o!.id), "bill_requested")) onDone(); }}>{t("action_request_bill")}</Button></div>
        </Modal>
      )}
    </>
  );
}
