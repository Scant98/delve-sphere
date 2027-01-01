"use client";
import { useContext, useState } from "react";
import { eatDayStart } from "@/lib/client";
import { formatTzs, vatOf } from "@/lib/money";
import { balanceOf, canPay, cart, isManager, type CartLine } from "@/lib/pos/ops";
import { dayText } from "@/lib/pos/receipt";
import type { Order, OrderItem } from "@/lib/types";
import { uuid } from "@/lib/client";
import { MethodBadges } from "../order-bits";
import { useNow } from "../store";
import { Button, cx } from "../ui";
import { Composer, ItemState, TotalRows } from "./composer";
import { Ask, AskText, BIG, Chip, engine, Icon, IconButton, Note, Say, State, Tzs, useAge, useKept, useMethodName, usePos, useRun, useT, useTitle } from "./kit";
import { DiscountBox, PayBox, PrintOrder, ReceiptBox, share } from "./pay";
import { AddItems } from "./add-items";
import { Report } from "./report";
import { CashierShift } from "./shift";

type Tab = "tab_to_pay" | "tab_new_sale" | "tab_today" | "tab_report" | "tab_shift";
const ICON = { tab_to_pay: "pay", tab_new_sale: "cart", tab_today: "today", tab_report: "report", tab_shift: "lock" } as const, LIST = "card divide-y divide-line overflow-hidden";
const TONE = { open: "text-teal-hi", billing: "text-warn", paid: "text-signal", void: "text-crit" } as const;

/** Orders waiting for payment, a new sale, today's sales with their receipts, the day report and closing the shift. */
export function Counter() {
  const t = useT(), v = usePos(), say = useContext(Say), retail = v.business!.vertical === "retail", now = useNow() + v.skew;
  const tabs: Tab[] = [...(retail ? ["tab_new_sale", "tab_to_pay"] as const : ["tab_to_pay", "tab_new_sale"] as const), "tab_today", "tab_report", "tab_shift"];
  const [tab, setTab] = useState<Tab>(tabs[0]), [open, setOpen] = useState<string | null>(null), [paying, setPaying] = useKept<string | null>("paying", null);
  const oldest = (a: Order, b: Order) => a.createdAt - b.createdAt;
  const toPay = [...v.orders.filter((o) => o.status === "billing").sort(oldest), ...v.orders.filter((o) => o.status === "open" && o.total > 0).sort(oldest)];
  const day = eatDayStart(now), today = v.orders.filter((o) => (o.status === "paid" || o.status === "void") && (o.closedAt ?? 0) >= day).sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));
  const paid = today.filter((o) => o.status === "paid"), list = tab === "tab_to_pay" ? toPay : today;
  const shown = v.orders.find((o) => o.id === open), pay = v.orders.find((o) => o.id === paying);
  const count: Partial<Record<Tab, number>> = { tab_to_pay: toPay.length, tab_shift: v.waiting.length };
  const row = (o: Order) => <Row key={o.id} o={o} now={now} on={o.id === open} onClick={() => setOpen(o.id)} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col-reverse min-[700px]:flex-row">
      {/* The cashier's sections: along the side on a tablet, under the thumb on a phone. */}
      <div role="tablist" className="on-nav grid shrink-0 auto-cols-fr grid-flow-col gap-1 bg-nav px-1.5 py-1.5 min-[700px]:w-26 min-[700px]:auto-rows-min min-[700px]:grid-flow-row min-[700px]:content-start min-[700px]:px-2 min-[700px]:py-3">
        {tabs.map((x) => (
          <button key={x} type="button" role="tab" aria-selected={x === tab} onClick={() => { setTab(x); setOpen(null); }} className={cx("flex min-h-14 touch-manipulation flex-col items-center justify-center gap-1 rounded-xl px-0.5 text-center text-xs leading-tight transition-colors min-[700px]:min-h-18 min-[700px]:text-[0.8125rem]", x === tab ? "bg-white/15 font-semibold text-white" : "text-nav-soft hover:bg-white/10")}>
            <span className="relative"><Icon d={ICON[x]} />{!!count[x] && <span className="tnum absolute -top-1.5 left-4 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-xs font-semibold text-[#003b33]">{count[x]}</span>}</span>{t(x)}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {tab === "tab_new_sale" ? <Sale retail={retail} onCharge={setPaying} /> : tab === "tab_report" ? <Report /> : tab === "tab_shift" ? <CashierShift /> : (
          <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1">
            <div className={cx("relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-4 pb-6", shown && "hidden min-[900px]:block")}>
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 px-1"><h1 className="text-[1.75rem] leading-tight font-medium tracking-tight">{t(tab)}</h1><Tzs n={(tab === "tab_to_pay" ? toPay : paid).reduce((n, o) => n + (tab === "tab_to_pay" ? balanceOf(o) : o.total), 0)} className="text-2xl" />
                {tab === "tab_today" && <p className="w-full text-sm text-signal">{t("summary_today", paid.length)}</p>}</div>
              {tab === "tab_today" && <Button className="mb-3 min-h-12 w-full" onClick={() => share(dayText(v.business!, today, now, t), t("summary_share_subject", v.business!.name), () => say(t("copied")))}><Icon d="share" className="size-5" />{t("action_share_summary")}</Button>}
              {!list.length ? <Note>{t(tab === "tab_to_pay" ? "counter_nothing_to_pay" : "counter_nothing_today")}</Note>
                : tab === "tab_today" ? <ul className={LIST}>{list.map(row)}</ul>
                // Who asked for the bill comes first.
                : (["billing", "open"] as const).map((s) => { const l = toPay.filter((o) => o.status === s); return l.length > 0 && <section key={s} className="mb-5"><h2 className="mb-2 px-1 font-medium">{t(`group_${s}`)} <span className="tnum font-normal text-signal">{l.length}</span></h2><ul className={LIST}>{l.map(row)}</ul></section>; })}
            </div>
            <div className={cx("relative min-h-0 min-w-0 flex-[1.2] overflow-y-auto overscroll-contain px-3 pt-2", !shown && "hidden min-[900px]:block")}>
              {shown ? <Detail key={shown.id} o={shown} onBack={() => setOpen(null)} onPay={() => setPaying(shown.id)} paying={!!pay} /> : list.length > 0 && <Note>{t("counter_select_order")}</Note>}
            </div>
          </div>
        )}
      </div>
      {pay && (pay.status !== "void") && <PayBox key={pay.id} o={pay} onClose={() => { setPaying(null); if (pay.status === "paid") setOpen(null); }} />}
    </div>
  );
}

function useNames() {
  const v = usePos();
  return { table: (o: Order) => v.tables.find((x) => x.id === o.tableId)?.name, staff: (o: Order) => o.staffName ?? (o.staffId === v.me?.id ? v.me.name : v.staff.find((s) => s.id === o.staffId)?.name) };
}

function Row({ o, now, on, onClick }: { o: Order; now: number; on: boolean; onClick: () => void }) {
  const t = useT(), title = useTitle(), age = useAge(), who = useNames(), live = o.status === "open" || o.status === "billing";
  return (
    <li>
      <button type="button" onClick={onClick} className={cx("flex min-h-19 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-tint", on && "bg-tint")}>
        <span className="min-w-0 flex-1">
          <span className="block text-[1.0625rem] leading-snug font-semibold break-words">{title(o, who.table(o))}</span>
          <span className="mt-0.5 block text-sm text-signal">{[o.number ? t("order_short", o.number) : t("pending_sync"), who.staff(o), o.customerName, live && age(now - o.createdAt)].filter(Boolean).join(" · ")}</span>
          {o.status === "void" && <span className="block text-sm"><OrderState o={o} /></span>}
          <MethodBadges order={o} business={usePos().business} />
        </span>
        <span className="text-right"><Tzs n={o.total} className={cx("block text-lg", o.status === "void" && "text-signal line-through")} />
          {live && o.paid > 0 && <span className="tnum block text-sm font-medium text-warn">{t("balance_short", formatTzs(balanceOf(o)))}</span>}</span>
        <Icon d="next" className="size-5 text-signal" />
      </button>
    </li>
  );
}
const OrderState = ({ o }: { o: Order }) => { const t = useT(); return <State className={TONE[o.status]}>{t(o.status === "billing" ? "table_billing" : `status_${o.status}`)}</State>; };

function Detail({ o, onBack, onPay, paying }: { o: Order; onBack: () => void; onPay: () => void; paying: boolean }) {
  const t = useT(), v = usePos(), run = useRun(), title = useTitle(), nameOf = useMethodName(), who = useNames(), e = engine(), role = v.me!.role;
  const [ask, setAsk] = useState<"discount" | "void" | null>(null), [item, setItem] = useState<OrderItem | null>(null), [adding, setAdding] = useState(false);
  const live = o.status === "open" || o.status === "billing", clean = live && !o.payments.length;
  return (
    <div className="card mt-2 mb-6 space-y-3 p-4">
      <div className="flex items-start gap-1">
        <IconButton icon="back" label={t("back_to_orders")} onClick={onBack} className="-mt-1.5 -ml-3 min-[900px]:hidden" />
        <div className="min-w-0 flex-1"><h2 className="text-2xl leading-tight font-medium tracking-tight">{title(o, who.table(o))}</h2><p className="text-sm text-signal"><OrderState o={o} /> · {[o.number ? t("order_short", o.number) : t("pending_sync"), o.customerName, who.staff(o)].filter(Boolean).join(" · ")}</p></div>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {o.items.filter((i) => !i.voided).map((i) => (
          <li key={i.id} className="flex min-h-13 items-center gap-2 py-2">
            <div className="min-w-0 flex-1"><p className="leading-snug font-medium break-words"><span className="tnum text-teal-hi">{i.qty}×</span> {i.name}</p>{i.note && <p className="text-sm font-medium text-warn">{t("note_prefix", i.note)}</p>}{live && i.status !== "draft" && <ItemState s={i.status} />}</div>
            <span className="tnum font-semibold whitespace-nowrap">{formatTzs(i.unitPrice * i.qty)}</span>
            {isManager(role) && clean && i.status !== "served" && <IconButton icon="bin" label={`${t("action_void")}: ${i.name}`} onClick={() => setItem(i)} className="-mr-2 text-signal" />}
          </li>
        ))}
      </ul>
      {live && canPay(role) && <Button className="min-h-12 w-full" onClick={() => setAdding(true)}><Icon d="plus" className="size-5" />{t("action_add_item")}</Button>}
      {adding && <AddItems o={o} onClose={() => setAdding(false)} />}
      <TotalRows o={o} />
      {o.payments.map((p) => <p key={p.id} className="flex justify-between gap-3 text-sm text-signal"><span>{nameOf(p.method)}{p.reference && ` (${p.reference})`}</span><span className="tnum whitespace-nowrap">{formatTzs(p.amount)}</span></p>)}
      {live && <>
        {o.paid > 0 && <p className="flex items-baseline justify-between gap-3 text-lg font-medium text-warn"><span>{t("pay_balance_due")}</span><Tzs n={balanceOf(o)} className="text-2xl" /></p>}
        {/* Stays in sight under a long order. */}
        {canPay(role) && <Button variant="primary" className={cx(BIG, "sticky bottom-3 shadow-card")} disabled={o.total <= 0} onClick={onPay}>{t("action_pay", formatTzs(balanceOf(o)))}</Button>}
        {v.business!.vertical === "restaurant" && !paying && <PrintOrder o={o} table={who.table(o)} staff={who.staff(o)} />}
        {clean && <div className="flex gap-2">
          {canPay(role) && o.subtotal > 0 && <Button className="min-h-12 flex-1" onClick={() => setAsk("discount")}>{t("action_discount")}</Button>}
          {isManager(role) && <Button variant="ghost" className="min-h-12 flex-1 bg-raised text-crit" onClick={() => setAsk("void")}>{t("action_void_order")}</Button>}
        </div>}
      </>}
      {o.status === "paid" && !paying && <ReceiptBox o={o} table={who.table(o)} staff={who.staff(o)} />}
      {o.status === "void" && <p className="text-signal">{t("void_reason_shown", o.voidReason ?? "-")}</p>}
      {ask === "discount" && <DiscountBox o={o} onClose={() => setAsk(null)} />}
      {ask === "void" && <AskText title={t("void_order_title")} label={t("void_reason_label")} action={t("action_void_order")} required onSave={(r) => { if (run(() => e.void(o.id, r))) onBack(); }} onClose={() => setAsk(null)} />}
      {item && <Ask title={t("void_item_title", item.name)} text={t("void_item_text")} action={t("action_void")} onYes={() => run(() => e.update(o.id, item.id, { voided: true }))} onClose={() => setItem(null)} />}
    </div>
  );
}

function Sale({ retail, onCharge }: { retail: boolean; onCharge: (id: string) => void }) {
  const t = useT(), v = usePos(), run = useRun(), [lines, setLines] = useKept<CartLine[]>("sale", []), [type, setType] = useKept<"counter" | "takeaway">("sale_type", "counter"), [round, setRound] = useState(0);
  const items = cart.lines(lines, v.products), total = items.reduce((n, i) => n + i.unitPrice * i.qty, 0);
  return (
    <Composer
      key={round} lines={items} totals={{ total, subtotal: total, discount: 0, vat: vatOf(total, v.business!.vatRatePercent) }}
      actions={{ add: (p) => setLines(cart.add(lines, p.id, uuid())), qty: (i, n) => setLines(cart.qty(lines, i.id, n)), remove: (i) => setLines(cart.qty(lines, i.id, 0)), note: (i, n) => setLines(cart.note(lines, i.id, n)), custom: (n, p) => setLines(cart.addCustom(lines, n, p, uuid())) }}
      header={!retail && <div className="mb-1 flex gap-2"><Chip on={type === "counter"} onClick={() => setType("counter")}>{t("counter_sale")}</Chip><Chip on={type === "takeaway"} onClick={() => setType("takeaway")}>{t("takeaway")}</Chip></div>}
      footer={<Button variant="primary" className={BIG} disabled={!items.length} onClick={() => run(() => { const id = engine().create({ type: retail ? "counter" : type, items }); setLines([]); setType("counter"); setRound(round + 1); onCharge(id); })}>{t("action_charge", formatTzs(total))}</Button>}
    />
  );
}
