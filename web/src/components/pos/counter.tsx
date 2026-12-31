"use client";
import { useContext, useEffect, useState } from "react";
import { eatDayStart } from "@/lib/client";
import { formatTzs, vatOf } from "@/lib/money";
import { askedOf, balanceOf, canPay, cart, isManager, type CartLine } from "@/lib/pos/ops";
import { dayText } from "@/lib/pos/receipt";
import type { Order, OrderItem } from "@/lib/types";
import { uuid } from "@/lib/client";
import { DishThumb } from "../dish";
import { MethodBadges } from "../order-bits";
import { useNow } from "../store";
import { Badge, Button, cx } from "../ui";
import { Composer, ItemBadge, TotalRows } from "./composer";
import { Ask, AskText, BIG, Chip, engine, Icon, IconButton, keep, kept, Note, Say, screensOf, useAge, useKept, usePos, useRun, useT, useTitle } from "./kit";
import { GuestLink } from "./chat";
import { LogProblem } from "./desk";
import { PulseAlert, PulseBox } from "./pulse";
import { TrailSteps } from "./trail";
import { toCollect } from "@/lib/pos/delivery";
import { Deliveries } from "./deliveries";
import { DiscountBox, PayBox, ReceiptBox, share } from "./pay";
import { MoneyBanner, useReceived } from "./paymatch";

type Tab = "tab_to_pay" | "tab_new_sale" | "dl_tab" | "tab_today";
const TONE = { open: "teal", billing: "warn", paid: "neutral", void: "crit" } as const;

/** Orders waiting for payment, a new sale, and today's sales with their receipts. */
export function Counter() {
  const t = useT(), v = usePos(), say = useContext(Say), retail = v.business!.vertical === "retail", now = useNow() + v.skew;
  const tabs: Tab[] = retail ? ["tab_new_sale", "tab_to_pay", "tab_today"] : ["tab_to_pay", "tab_new_sale", "dl_tab", "tab_today"];
  const [tab, setTab] = useState<Tab>(() => (kept(screensOf() + "sale_first", false) ? "tab_new_sale" : (kept(screensOf() + "deliveries_first", false) || kept(screensOf() + "delivery", null)) && !retail ? "dl_tab" : tabs[0])), [open, setOpen] = useState<string | null>(null), [paying, setPaying] = useKept<string | null>("paying", null);
  useEffect(() => { keep(screensOf() + "sale_first", null); keep(screensOf() + "deliveries_first", null); }, []);   // followed once
  const oldest = (a: Order, b: Order) => a.createdAt - b.createdAt;
  const toPay = [...v.orders.filter((o) => o.status === "billing" && !o.delivery).sort(oldest), ...v.orders.filter((o) => o.status === "open" && o.total > 0 && !o.delivery).sort(oldest)];
  const day = eatDayStart(now), today = v.orders.filter((o) => (o.status === "paid" || o.status === "void") && (o.closedAt ?? 0) >= day).sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));
  const paid = today.filter((o) => o.status === "paid"), list = tab === "tab_to_pay" ? toPay : today;
  const money = useReceived();
  const shown = v.orders.find((o) => o.id === open), pay = v.orders.find((o) => o.id === paying);
  const count = { tab_to_pay: toPay.length, tab_new_sale: 0, dl_tab: v.orders.filter((o) => o.delivery && o.status !== "void" && (!o.delivery.doneAt || toCollect(o) > 0)).length, tab_today: today.length };
  return (
    <>
      <div className="border-b border-line bg-surface">
        <div className="mx-auto max-w-7xl">
          <p className="flex items-baseline justify-between gap-3 px-4 pt-2 text-signal"><span>{t("summary_today", paid.length)}</span><span className="tnum text-xl font-semibold text-teal-hi">{formatTzs(paid.reduce((n, o) => n + o.total, 0))}</span></p>
          <div role="tablist" className={cx("grid", tabs.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
            {tabs.map((x) => <button key={x} type="button" role="tab" aria-selected={x === tab} onClick={() => { setTab(x); setOpen(null); }} className={cx("min-h-13 border-b-2 text-sm font-semibold", x === tab ? "border-teal-hi text-teal-hi" : "border-transparent text-signal")}>{t(x)}{count[x] > 0 && ` (${count[x]})`}</button>)}
          </div>
        </div>
      </div>
      <MoneyBanner money={money} orders={v.orders.filter((o) => (o.status === "open" || o.status === "billing") && o.number > 0)} />
      {tab === "tab_new_sale" ? <Sale retail={retail} onCharge={setPaying} /> : tab === "dl_tab" ? <Deliveries onPay={setPaying} /> : (
        <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1">
          <div className={cx("min-h-0 flex-1 overflow-y-auto overscroll-contain p-3", shown && "hidden min-[800px]:block")}>
            {tab === "tab_today" && <Button className="mb-3 min-h-12 w-full" onClick={() => share(dayText(v.business!, today, now, t), t("summary_share_subject", v.business!.name), () => say(t("copied")))}><Icon d="share" className="size-5" />{t("action_share_summary")}</Button>}
            {tab === "tab_to_pay" && <div className="mb-3 empty:hidden"><PulseAlert onOpen={(o) => setOpen(o.id)} /></div>}
            {!list.length && <Note>{t(tab === "tab_to_pay" ? "counter_nothing_to_pay" : "counter_nothing_today")}</Note>}
            <ul className="space-y-2">{list.map((o) => <Row key={o.id} o={o} now={now} on={o.id === open} onClick={() => setOpen(o.id)} />)}</ul>
          </div>
          <div className={cx("min-h-0 flex-[1.2] overflow-y-auto overscroll-contain min-[800px]:border-l min-[800px]:border-line", !shown && "hidden min-[800px]:block")}>
            {shown ? <Detail key={shown.id} o={shown} onBack={() => setOpen(null)} onPay={() => setPaying(shown.id)} paying={!!pay} /> : <Note>{t("counter_select_order")}</Note>}
          </div>
        </div>
      )}
      {pay && (pay.status !== "void") && <PayBox key={pay.id} o={pay} money={money} onClose={() => { setPaying(null); if (pay.status === "paid") setOpen(null); }} />}
    </>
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
      <button type="button" onClick={onClick} className={cx("flex min-h-19 w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left", on ? "border-teal bg-teal/15" : "border-line bg-surface")}>
        <span className="min-w-0 space-y-0.5">
          <span className="flex flex-wrap items-center gap-2 text-lg font-semibold">{title(o, who.table(o))}<OrderBadge o={o} /></span>
          <span className="block truncate text-sm text-signal">{[o.number ? t("order_short", o.number) : t("pending_sync"), o.customerName, who.staff(o), live && age(now - o.createdAt)].filter(Boolean).join(" · ")}</span>
          <MethodBadges order={o} />
        </span>
        <span className="text-right"><span className="tnum block text-lg font-semibold whitespace-nowrap">{formatTzs(o.total)}</span>{live && o.paid > 0 && <span className="tnum text-xs text-warn">{t("balance_short", formatTzs(balanceOf(o)))}</span>}{live && askedOf(o) > 0 && <span className="tnum block text-xs text-warn">{t("pm_row", formatTzs(askedOf(o)))}</span>}</span>
      </button>
    </li>
  );
}
const OrderBadge = ({ o }: { o: Order }) => { const t = useT(); return <Badge tone={TONE[o.status]}>{t(o.status === "billing" ? "table_billing" : `status_${o.status}`)}</Badge>; };

function Detail({ o, onBack, onPay, paying }: { o: Order; onBack: () => void; onPay: () => void; paying: boolean }) {
  const t = useT(), v = usePos(), run = useRun(), title = useTitle(), who = useNames(), e = engine(), role = v.me!.role;
  const [ask, setAsk] = useState<"discount" | "void" | null>(null), [item, setItem] = useState<OrderItem | null>(null);
  const live = o.status === "open" || o.status === "billing", clean = live && !o.payments.length;
  return (
    <div className="space-y-3 p-3 pb-8">
      <div className="flex items-center gap-1">
        <IconButton icon="back" label={t("back_to_orders")} onClick={onBack} className="min-[800px]:hidden" />
        <div className="min-w-0 flex-1"><h2 className="text-2xl font-semibold">{title(o, who.table(o))}</h2><p className="truncate text-sm text-signal">{[o.number ? t("order_short", o.number) : t("pending_sync"), o.customerName, who.staff(o)].filter(Boolean).join(" · ")}</p></div>
        <OrderBadge o={o} />
      </div>
      <TrailSteps o={o} />
      <PulseBox key={o.promise?.at} o={o} />
      <div className="flex flex-wrap gap-2 empty:hidden">{o.type === "takeaway" && <GuestLink o={o} />}<LogProblem o={o} /></div>
      <ul className="divide-y divide-line border-y border-line">
        {o.items.filter((i) => !i.voided).map((i) => (
          <li key={i.id} className="flex min-h-13 items-center gap-2 py-1.5">
            <DishThumb line={i} among={o.items} />
            <div className="min-w-0 flex-1"><p className="font-medium"><span className="tnum text-teal-hi">{i.qty}×</span> {i.name}</p>{i.note && <p className="text-sm text-warn">{t("note_prefix", i.note)}</p>}{live && i.status !== "draft" && <ItemBadge s={i.status} />}</div>
            <span className="tnum font-medium">{formatTzs(i.unitPrice * i.qty)}</span>
            {isManager(role) && clean && i.status !== "served" && <IconButton icon="bin" label={`${t("action_void")}: ${i.name}`} onClick={() => setItem(i)} />}
          </li>
        ))}
      </ul>
      <TotalRows o={o} />
      {o.payments.map((p) => <p key={p.id} className="flex justify-between gap-3 text-sm text-signal"><span>{t(`method_${p.method}`)}{p.reference && ` (${p.reference})`}</span><span className="tnum">{formatTzs(p.amount)}</span></p>)}
      {live && <>
        {o.paid > 0 && <p className="flex justify-between font-semibold text-warn"><span>{t("pay_balance_due")}</span><span className="tnum">{formatTzs(balanceOf(o))}</span></p>}
        {canPay(role) && <Button variant="primary" className={BIG} disabled={o.total <= 0} onClick={onPay}>{t("action_pay", formatTzs(balanceOf(o)))}</Button>}
        {clean && <div className="flex gap-2">
          {canPay(role) && o.subtotal > 0 && <Button className="min-h-12 flex-1" onClick={() => setAsk("discount")}>{t("action_discount")}</Button>}
          {isManager(role) && <Button className="min-h-12 flex-1 text-crit" onClick={() => setAsk("void")}>{t("action_void_order")}</Button>}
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
      actions={{ add: (p) => setLines(cart.add(lines, p.id, uuid())), qty: (i, n) => setLines(cart.qty(lines, i.id, n)), remove: (i) => setLines(cart.qty(lines, i.id, 0)), note: (i, n) => setLines(cart.note(lines, i.id, n)) }}
      header={!retail && <div className="mb-1 flex gap-2"><Chip on={type === "counter"} onClick={() => setType("counter")}>{t("counter_sale")}</Chip><Chip on={type === "takeaway"} onClick={() => setType("takeaway")}>{t("takeaway")}</Chip></div>}
      footer={<Button variant="primary" className={BIG} disabled={!items.length} onClick={() => run(() => { const id = engine().create({ type: retail ? "counter" : type, items }); setLines([]); setType("counter"); setRound(round + 1); onCharge(id); })}>{t("action_charge", formatTzs(total))}</Button>}
    />
  );
}
