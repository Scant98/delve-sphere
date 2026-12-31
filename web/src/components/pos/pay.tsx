"use client";
import { useContext, useState } from "react";
import { createPortal } from "react-dom";
import { formatTzs } from "@/lib/money";
import { askedOf, balanceOf, canPay, changeOf } from "@/lib/pos/ops";
import { receiptText } from "@/lib/pos/receipt";
import { PAYMENT_METHODS, type MoneyView, type Order, type PaymentMethod } from "@/lib/types";
import { Badge, Button, cx, Modal } from "../ui";
import { BIG, Chip, engine, Icon, INPUT, Say, usePos, useRun, useT, useTitle } from "./kit";
import { Asked, ForThisBill } from "./paymatch";

const QUICK = [1000, 2000, 5000, 10_000, 20_000], KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"], digits = (s: string) => s.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9);

/** The phone's own share sheet; where there is none, the text is copied. */
export async function share(text: string, title: string, copied: () => void) {
  try { if (navigator.share) return await navigator.share({ title, text }); } catch (e) { if ((e as Error).name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); copied(); } catch { /* the text is on the screen */ }
}

export function ReceiptBox({ o, table, staff }: { o: Order; table?: string; staff?: string }) {
  const t = useT(), v = usePos(), say = useContext(Say), text = receiptText(v.business!, o, table, staff, t);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Button className="min-h-12" onClick={() => share(text, t("receipt_share_subject", v.business!.name), () => say(t("copied")))}><Icon d="share" className="size-5" />{t("action_share_receipt")}</Button>
        <Button className="min-h-12" onClick={() => window.print()}><Icon d="print" className="size-5" />{t("print")}</Button>
      </div>
      <pre className="mx-auto w-fit max-w-full overflow-x-auto rounded-lg bg-white p-4 font-mono text-xs leading-snug whitespace-pre text-black">{text}</pre>
      {/* What the printer gets: the page itself is hidden (globals.css). */}
      {createPortal(<pre className="receipt-paper pos-print">{text}</pre>, document.body)}
    </div>
  );
}

/** Takes payments until nothing is left to pay, then shows the receipt. */
export function PayBox({ o, money, onClose }: { o: Order; money?: MoneyView | null; onClose: () => void }) {
  const t = useT(), v = usePos(), title = useTitle(), table = v.tables.find((x) => x.id === o.tableId)?.name;
  if (o.status === "paid") return (
    <Modal title={t("pay_success_title")} onClose={onClose}>
      <div className="space-y-3">
        <p className="flex justify-between text-lg font-semibold"><span>{t("total")}</span><span className="tnum">{formatTzs(o.total)}</span></p>
        {changeOf(o) > 0 && <p className="flex justify-between text-2xl font-semibold text-teal-hi"><span>{t("receipt_change")}</span><span className="tnum">{formatTzs(changeOf(o))}</span></p>}
        <Button variant="primary" className={BIG} onClick={onClose}>{t("action_done")}</Button>
        <ReceiptBox o={o} table={table} staff={o.staffName ?? (o.staffId === v.me?.id ? v.me.name : undefined)} />
      </div>
    </Modal>
  );
  // A payment or a discount changes what is left, and the form starts again from there.
  return <Modal title={title(o, table)} onClose={onClose} sticky><div className="space-y-4"><Asked o={o} /><ForThisBill o={o} money={money} /><PayForm key={`${o.payments.length}:${balanceOf(o)}:${askedOf(o)}`} o={o} onClose={onClose} /></div></Modal>;
}

function PayForm({ o, onClose }: { o: Order; onClose: () => void }) {
  const t = useT(), v = usePos(), run = useRun(), asked = askedOf(o), whole = balanceOf(o), methods = v.business!.paymentMethods.length ? v.business!.paymentMethods : [...PAYMENT_METHODS];
  const [chosen, setMethod] = useState<PaymentMethod>(methods[0]), [text, setText] = useState(o.payments.length || asked ? "" : String(whole || "")), [ref, setRef] = useState(""), [off, setOff] = useState(false), [fresh, setFresh] = useState(true);
  const method = methods.includes(chosen) ? chosen : methods[0], cash = method === "cash", left = Math.max(0, whole - asked), amount = Number(text || 0);
  // After a part payment the amount starts empty: a second tap on the button must never take the rest.
  const over = !cash && amount > left, fine = amount > 0 && !over, ready = fine && (cash || !!ref.trim());
  // The same transaction id twice is usually an old message shown again. One payment for two bills does happen, so this warns and does not refuse.
  const used = !cash && ref.trim() ? v.orders.find((x) => x.payments.some((p) => p.method === method && p.reference?.trim().toUpperCase() === ref.trim().toUpperCase())) : undefined;
  // The first key replaces the suggested amount instead of adding to it.
  const key = (k: string) => { setText(k === "⌫" ? text.slice(0, -1) : ((n) => (n.length > 9 ? text : n))(((fresh ? "" : text) + k).replace(/^0+/, ""))); setFresh(false); };
  // Everything that is left has been asked for: taking it here as well would take it twice.
  if (asked > 0 && !left) return (
    <div className="space-y-3">
      {o.payments.map((p) => <p key={p.id} className="text-sm text-signal">✓ {t(`method_${p.method}`)}{p.reference && ` (${p.reference})`} · {formatTzs(p.amount)}</p>)}
      <p className="text-sm text-signal">{t("pm_all")}</p>
      <Button variant="ghost" className="min-h-12 w-full" onClick={onClose}>{t("action_close")}</Button>
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div><p className="text-sm text-signal">{t(asked ? "pm_left" : "pay_balance_due")}</p><p className="tnum text-3xl font-semibold text-teal-hi">{formatTzs(left)}</p></div>
        <div className="flex flex-col items-end gap-1">{o.number > 0 && <Badge>{t("order_short", o.number)}</Badge>}
          {canPay(v.me!.role) && !o.payments.length && o.subtotal > 0 && <Button variant="ghost" className="min-h-12 text-teal-hi" onClick={() => setOff(true)}>{t("action_discount")}{o.discount > 0 && ` −${formatTzs(o.discount)}`}</Button>}</div>
      </div>
      {o.payments.map((p) => <p key={p.id} className="text-sm text-signal">✓ {t(`method_${p.method}`)}{p.reference && ` (${p.reference})`} · {formatTzs(p.amount)}</p>)}
      <div role="group" aria-label={t("pay_method")} className="flex flex-wrap gap-2">{methods.map((m) => <Chip key={m} on={m === method} onClick={() => { setMethod(m); if (m !== "cash" && amount > left) { setText(String(left)); setFresh(true); } }}>{t(`method_${m}`)}</Chip>)}</div>
      {!cash && <label className="block space-y-1.5"><span className="text-sm font-medium">{t("pay_reference")}</span><input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} autoCapitalize="characters" autoComplete="off" className={INPUT} /><span className="block text-xs text-signal">{t("pm_or_wait")}</span>{used && <span role="alert" className="block text-sm font-medium text-warn">{t("pm_used", used.number || used.id.slice(-4).toUpperCase())}</span>}</label>}
      <div><p className="text-sm text-signal">{t(cash ? "pay_cash_received" : "pay_amount")}</p><p className="tnum text-4xl font-semibold" aria-live="polite">{formatTzs(amount)}</p></div>
      {cash && <div className="grid grid-cols-3 gap-2">{[left, ...QUICK].map((n, i) => <Button key={i} className="tnum min-h-12" onClick={() => { setText(String(n)); setFresh(true); }}>{i ? n.toLocaleString("en-US") : t("pay_exact")}</Button>)}</div>}
      <div className="grid grid-cols-3 gap-2">{KEYS.map((k) => <button key={k} type="button" onClick={() => key(k)} aria-label={k === "⌫" ? t("pin_delete") : k} className="min-h-13 touch-manipulation rounded-xl border border-line bg-raised text-xl font-medium active:bg-teal/30">{k}</button>)}</div>
      <div className="sticky bottom-0 -mx-5 -mb-5 space-y-2 border-t border-line bg-surface p-5 pt-3">
        <p className={cx("min-h-7 font-semibold", over ? "text-crit" : amount < left ? "text-warn" : "text-teal-hi", cash && amount > left && "text-xl")}>
          {!amount ? t("pay_err_amount") : over ? t("pay_err_overpay") : amount > left ? t("pay_change", formatTzs(amount - left)) : amount < left ? t("pay_remaining_after", formatTzs(left - amount)) : t("pay_settles")}</p>
        <Button variant="primary" className={BIG} disabled={!ready} onClick={() => run(() => engine().pay(o.id, method, amount, ref))}>{t("pay_confirm")} {ready && formatTzs(amount)}</Button>
        {!cash && <Button className={BIG} disabled={!fine} onClick={() => run(() => void engine().ask(o.id, method, amount))}>{t("pm_wait")} {fine && formatTzs(amount)}</Button>}
        <Button variant="ghost" className="min-h-11 w-full" onClick={onClose}>{t("action_close")}</Button>
      </div>
      {off && <DiscountBox o={o} onClose={() => setOff(false)} />}
    </div>
  );
}

export function DiscountBox({ o, onClose }: { o: Order; onClose: () => void }) {
  const t = useT(), run = useRun(), [text, setText] = useState(o.discount ? String(o.discount) : ""), [reason, setReason] = useState(o.discountReason ?? "");
  const amount = Number(text || 0), ok = amount <= o.subtotal, save = (n: number) => { if (run(() => engine().discount(o.id, n, reason))) onClose(); };
  const part = (p: number) => Math.floor((2 * o.subtotal * p + 100) / 200);
  return (
    <Modal title={t("discount_title")} onClose={onClose}>
      <div className="space-y-4">
        <p className="flex justify-between text-signal"><span>{t("subtotal")}</span><span className="tnum">{formatTzs(o.subtotal)}</span></p>
        <div className="grid grid-cols-4 gap-2">{[5, 10, 15, 20].map((p) => <Chip key={p} on={amount > 0 && amount === part(p)} onClick={() => setText(String(part(p)))}>{p}%</Chip>)}</div>
        <label className="block space-y-1.5"><span className="text-sm font-medium">{t("discount_amount")}</span><input inputMode="numeric" value={text} onChange={(e) => setText(digits(e.target.value))} aria-invalid={!ok} className={INPUT} />{!ok && <span role="alert" className="block text-sm text-crit">{t("discount_err_too_big")}</span>}</label>
        <label className="block space-y-1.5"><span className="text-sm font-medium">{t("discount_reason")}</span><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={100} className={INPUT} /></label>
        <p className="flex justify-between text-lg font-semibold"><span>{t("discount_total_after")}</span><span className="tnum text-teal-hi">{formatTzs(o.subtotal - Math.min(amount, o.subtotal))}</span></p>
        <Button variant="primary" className={BIG} disabled={!ok || (!amount && !o.discount)} onClick={() => save(amount)}>{t("action_apply_discount")}</Button>
        {o.discount > 0 && <Button variant="ghost" className="min-h-11 w-full text-crit" onClick={() => save(0)}>{t("action_remove_discount")}</Button>}
      </div>
    </Modal>
  );
}
