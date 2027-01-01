"use client";
import { useState } from "react";
import { formatTzs, vatOf } from "@/lib/money";
import { cart, drafts, isClosed, isManager, type CartLine } from "@/lib/pos/ops";
import type { Order, OrderType, Table } from "@/lib/types";
import { useNow } from "../store";
import { Button, cx, Modal } from "../ui";
import { uuid } from "@/lib/client";
import { Composer } from "./composer";
import { PrintOrder } from "./pay";
import { WaiterShift } from "./shift";
import { Ask, BIG, engine, Icon, IconButton, INPUT, Note, State, useAge, useKept, usePos, useRun, useT } from "./kit";

interface At { orderId?: string; tableId?: string; type: OrderType }
const readyIn = (o: Order) => o.items.filter((i) => !i.voided && i.status === "ready").length;
const live = (o: Order) => !isClosed(o);
/** Who opened the table's first open check, so the floor shows whose table it is. */
const waiterOf = (o: Order, me: { id: string; name: string } | null, staff: { id: string; name: string }[]) => o.staffName ?? (o.staffId === me?.id ? me.name : staff.find((s) => s.id === o.staffId)?.name) ?? null;

/** Tables by zone, and one order at a time. A new order exists only once it is sent, so going back never leaves empty orders. */
export function Waiter() {
  const t = useT(), v = usePos(), [at, setAt] = useKept<At | null>("at", null), [lines, setLines] = useKept<CartLine[]>("order", []), [name, setName] = useKept("customer", "");
  const [pick, setPick] = useState<Table | null>(null), [leaving, setLeaving] = useState(false), [closing, setClosing] = useState(false);
  const go = (n: At | null) => { setLines([]); setName(""); setAt(n); setPick(null); };
  const leave = () => (at && !at.orderId && lines.length ? setLeaving(true) : go(null));
  const checks = pick ? v.orders.filter((o) => live(o) && o.tableId === pick.id).sort((a, b) => a.createdAt - b.createdAt) : [];
  if (closing && !at) return <WaiterShift onBack={() => setClosing(false)} onOrder={(o) => { setClosing(false); go({ orderId: o.id, tableId: o.tableId, type: o.type }); }} />;
  return (
    <>
      {at ? <OrderPage at={at} setAt={setAt} lines={lines} setLines={setLines} name={name} setName={setName} onBack={leave} onDone={() => go(null)} onAnother={() => go({ tableId: at.tableId, type: "dine_in" })} />
        : <Floor onTable={(x, open) => (open.length === 0 ? go({ tableId: x.id, type: "dine_in" }) : open.length === 1 ? go({ orderId: open[0].id, tableId: x.id, type: "dine_in" }) : setPick(x))} onOrder={(o) => go({ orderId: o.id, type: o.type })} onTakeaway={() => go({ type: "takeaway" })} onClose={v.me!.role === "waiter" ? () => setClosing(true) : undefined} />}
      {pick && (
        <Modal title={t("table_checks_title", pick.name)} onClose={() => setPick(null)}>
          <ul className="mb-3 space-y-2">{checks.map((o) => (
            <li key={o.id}><button type="button" onClick={() => go({ orderId: o.id, tableId: pick.id, type: "dine_in" })} className="flex min-h-16 w-full items-center justify-between gap-3 rounded-xl bg-raised px-4 text-left active:bg-tint">
              <span><span className="font-semibold">{t("order_short", o.number || "–")}</span><span className="block text-sm"><State className={o.status === "billing" ? "text-warn" : "text-teal-hi"}>{t(o.status === "billing" ? "table_billing" : "table_occupied")}</State></span></span><span className="tnum text-lg font-semibold whitespace-nowrap">{formatTzs(o.total)}</span></button></li>
          ))}</ul>
          <Button className={BIG} onClick={() => go({ tableId: pick.id, type: "dine_in" })}>{t("action_another_check")}</Button>
        </Modal>
      )}
      {leaving && <Ask title={t("discard_cart_title")} text={t("discard_cart_text")} action={t("action_discard")} onYes={() => go(null)} onClose={() => setLeaving(false)} />}
    </>
  );
}

function Floor({ onTable, onOrder, onTakeaway, onClose }: { onClose?: () => void; onTable: (t: Table, open: Order[]) => void; onOrder: (o: Order) => void; onTakeaway: () => void }) {
  const t = useT(), v = usePos(), age = useAge(), now = useNow() + v.skew, open = v.orders.filter(live);
  const tables = v.tables.filter((x) => x.active || open.some((o) => o.tableId === x.id)), zones = [...new Set(tables.map((x) => x.zone || ""))].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  const loose = open.filter((o) => !o.tableId && o.type === "takeaway").sort((a, b) => a.createdAt - b.createdAt);
  const ready = [...tables.filter((x) => open.some((o) => o.tableId === x.id && readyIn(o))).map((x) => x.name), ...loose.filter(readyIn).map((o) => t("order_short", o.number || "–"))];
  const card = (key: string, title: string, corner: string | null, who: string | null, list: Order[], onClick: () => void) => {
    const billing = list.some((o) => o.status === "billing"), n = list.reduce((k, o) => k + readyIn(o), 0), quiet = n ? "" : "text-signal";
    const state = [n > 0 && t("badge_ready", n), billing && t("table_billing")].filter(Boolean).join(" · ") || t(list.length ? "table_occupied" : "table_free");
    return (
      <li key={key}>
        <button type="button" onClick={onClick} className={cx("card flex h-full min-h-32 w-full touch-manipulation flex-col justify-between gap-2 p-3.5 text-left transition active:scale-[0.98]", n ? "accent-fill" : billing ? "bg-warn/15" : list.length > 0 && "bg-tint")}>
          <span className="flex w-full flex-wrap items-baseline justify-between gap-x-2"><span className="max-w-full text-xl leading-tight font-semibold break-words">{title}</span><span className={cx("text-sm whitespace-nowrap", quiet)}>{list.length ? age(now - Math.min(...list.map((o) => o.createdAt))) : corner}</span></span>
          <span className="w-full min-w-0">
            {who && <span className={cx("block truncate text-sm", quiet)}>{who}</span>}
            {list.length > 0 && <span className="tnum block font-semibold whitespace-nowrap">{formatTzs(list.reduce((k, o) => k + o.total, 0))}</span>}
            <State className={cx("mt-1 text-sm", n ? "" : billing ? "text-warn" : list.length ? "text-teal-hi" : "text-signal")}>{state}</State>
          </span>
        </button>
      </li>
    );
  };
  const grid = "grid grid-cols-2 gap-3 min-[600px]:grid-cols-3 min-[800px]:grid-cols-4 min-[1100px]:grid-cols-5", zone = "mb-2.5 text-lg font-medium";
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="mx-auto max-w-7xl space-y-5 px-4 pt-4 pb-8">
        <div className="flex flex-wrap items-center gap-2"><h1 className="mr-auto text-[1.75rem] leading-tight font-medium tracking-tight max-sm:w-full">{t("floor_title")}</h1>{onClose && <Button className="min-h-12 max-sm:flex-1" onClick={onClose}><Icon d="lock" className="size-5" />{t("tab_shift")}</Button>}<Button variant="primary" className="min-h-12 max-sm:flex-1" onClick={onTakeaway}><Icon d="plus" className="size-5" />{t("action_new_takeaway")}</Button></div>
        {ready.length > 0 && <p role="status" className="accent-fill rounded-2xl px-4 py-3.5 text-lg font-semibold">{t("floor_ready_banner", ready.join(", "))}</p>}
        {!tables.length && !loose.length && <Note>{t("floor_no_tables")}</Note>}
        {zones.map((z) => (
          <section key={z}><h2 className={zone}>{z || t("zone_other")}</h2>
            <ul className={grid}>{tables.filter((x) => (x.zone || "") === z).map((x) => { const l = open.filter((o) => o.tableId === x.id); const first = [...l].sort((a, b) => a.createdAt - b.createdAt)[0], waiter = first ? waiterOf(first, v.me, v.staff) : null;
            return card(x.id, x.name, x.seats ? t("seats", x.seats) : null, [waiter, l.length > 1 && t("checks", l.length)].filter(Boolean).join(" · ") || null, l, () => onTable(x, l)); })}</ul></section>
        ))}
        {loose.length > 0 && <section><h2 className={zone}>{t("zone_takeaway")}</h2><ul className={grid}>{loose.map((o) => card(o.id, t("order_short", o.number || "–"), null, o.customerName ?? null, [o], () => onOrder(o)))}</ul></section>}
      </div>
    </div>
  );
}

function OrderPage({ at, setAt, lines, setLines, name, setName, onBack, onDone, onAnother }: {
  at: At; setAt: (a: At) => void; lines: CartLine[]; setLines: (l: CartLine[]) => void; name: string; setName: (s: string) => void; onBack: () => void; onDone: () => void; onAnother: () => void;
}) {
  const t = useT(), v = usePos(), run = useRun(), e = engine(), [billing, setBilling] = useState(false);
  const o = at.orderId ? v.orders.find((x) => x.id === at.orderId) : undefined, table = v.tables.find((x) => x.id === at.tableId)?.name;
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
  }, "sent_to_kitchen");
  return (
    <>
      <div className="mx-auto flex w-full max-w-7xl items-center gap-1 px-1 pt-1.5 pr-3">
        <IconButton icon="back" label={t("back_to_tables")} onClick={onBack} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl leading-tight font-medium tracking-tight">{at.type === "dine_in" ? t("table_title", table ?? "?") : t("takeaway")} <span className="text-lg text-signal">{o ? t("order_short", o.number || "–") : t("order_new")}</span></h1>
          {o && !o.number && <p className="truncate text-xs text-warn">{t("pending_sync")}</p>}
          {o?.status === "billing" && <State className="text-sm text-warn">{t("table_billing")}</State>}
        </div>
        {at.type === "dine_in" && o && !closed && <Button variant="ghost" className="min-h-12 shrink-0" onClick={onAnother}>{t("action_another_check")}</Button>}
      </div>
      <Composer
        key={at.orderId ?? "new"} lines={items} totals={totals} canVoidSent={isManager(v.me!.role) && !closed} startOnCart={!!at.orderId} locked={closed}
        actions={{
          add: (p) => (at.orderId ? run(() => e.add(at.orderId!, p.id)) : setLines(cart.add(lines, p.id, uuid()))),
          qty: (i, n) => (at.orderId ? run(() => e.update(at.orderId!, i.id, n < 1 ? { voided: true } : { qty: Math.min(999, n) })) : setLines(cart.qty(lines, i.id, n))),
          remove: (i) => (at.orderId ? run(() => e.update(at.orderId!, i.id, { voided: true })) : setLines(cart.qty(lines, i.id, 0))),
          note: (i, n) => (at.orderId ? run(() => e.update(at.orderId!, i.id, { note: n })) : setLines(cart.note(lines, i.id, n))),
          serve: closed ? undefined : (l) => run(() => l.forEach((i) => e.status(at.orderId!, i.id, "served"))),
          custom: closed ? undefined : (n, p) => (at.orderId ? run(() => e.addCustom(at.orderId!, n, p)) : setLines(cart.addCustom(lines, n, p, uuid()))),
        }}
        header={!o && at.type === "takeaway" ? <input value={name} onChange={(x) => setName(x.target.value)} maxLength={100} placeholder={t("customer_name_optional")} aria-label={t("customer_name_optional")} className={cx(INPUT, "mb-2")} />
          : o?.customerName && <p className="mb-1 text-lg font-medium">{o.customerName}</p>}
        footer={closed ? <p className="text-signal">{t(o!.status === "paid" ? "order_is_paid" : "order_is_void")}</p> : <>
          {/* One next step at a time: send what is new, then ask for the bill. */}
          {(!o || waiting > 0) && <Button variant="primary" className={BIG} disabled={!waiting} onClick={send}>{t("action_send_kitchen")}{waiting > 0 && ` (${waiting})`}</Button>}
          {o && (o.status === "billing" ? <State className="text-warn">{t("bill_waiting")}</State>
            : waiting > 0 ? sent && <p className="text-sm text-signal">{t("send_before_bill")}</p>
            : <Button className={BIG} disabled={!sent} onClick={() => setBilling(true)}>{t("action_request_bill")}</Button>)}
          {o && <PrintOrder o={o} table={table} staff={waiterOf(o, v.me, v.staff) ?? undefined} />}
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
