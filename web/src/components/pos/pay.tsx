"use client";
import { useContext, useState } from "react";
import { createPortal } from "react-dom";
import { formatTzs } from "@/lib/money";
import { balanceOf, canPay, changeOf } from "@/lib/pos/ops";
import { receiptText, slipText, type Printed } from "@/lib/pos/receipt";
import { splitPay, type SplitRow } from "@/lib/pos/split";
import { offeredMethods } from "@/lib/pay-methods";
import type { Order, PrintKind } from "@/lib/types";
import { useNow } from "../store";
import { Badge, Button, cx, Modal } from "../ui";
import { BIG, Chip, engine, Icon, INPUT, keep, kept, Say, usePos, useMethodName, useRun, useT, useTitle } from "./kit";
import { AddItems } from "./add-items";

const QUICK = [1000, 2000, 5000, 10_000, 20_000], KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"], digits = (s: string) => s.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9);

/** The phone's own share sheet; where there is none, the text is copied. */
export async function share(text: string, title: string, copied: () => void) {
  try { if (navigator.share) return await navigator.share({ title, text }); } catch (e) { if ((e as Error).name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); copied(); } catch { /* the text is on the screen */ }
}

/** An iPhone or iPad (which calls itself a Mac): its own print window only knows AirPrint printers, so first say how to get the usual ones to work. */
const onApple = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 0);

/**
 * Where an Android device prints for the business, Print goes there: a browser never finds Bluetooth printers. The browser's own print window
 * stays within reach, for a computer with its own printer.
 */
function PrintButton({ o, kind, label, here }: { o: Order; kind: PrintKind; label: string; here: () => void }) {
  const t = useT(), v = usePos(), say = useContext(Say), [busy, setBusy] = useState(false), [bad, setBad] = useState<"silent" | "offline" | "failed" | "nobody" | null>(null);
  const asks = v.printer.includes(kind);
  const icon = <Icon d="print" className="size-5" />, wide = kind === "order" ? "w-full" : "";
  if (!asks && !onApple()) return <Button className={cx("min-h-12", wide)} onClick={here}>{icon}{label}</Button>;
  const ask = async () => {
    if (!asks) return setBad("nobody");
    setBusy(true); setBad(null);
    const r = await engine().print(o.id, kind);
    setBusy(false);
    if (r === "sent") say(t("print_sent")); else setBad(r);
  };
  return <>
    <Button className={cx("min-h-12", wide)} disabled={busy} onClick={ask}>{icon}{busy ? t("print_asking") : label}</Button>
    <div className={kind === "receipt" ? "col-span-2 text-end" : "text-center"}>
      {bad && !(asks && bad === "nobody") && <p role="alert" className="text-start text-sm text-crit">{t(({ silent: "print_silent", offline: "err_offline", failed: "err_server", nobody: "print_nobody" } as const)[bad])}</p>}
      <button type="button" className="min-h-11 text-sm underline underline-offset-4" onClick={here}>{t("print_here")}</button>
    </div>
  </>;
}

export function ReceiptBox({ o, table, staff }: { o: Order; table?: string; staff?: string }) {
  const t = useT(), v = usePos(), say = useContext(Say), text = receiptText(v.business!, o, table, staff, t);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Button className="min-h-12" onClick={() => share(text, t("receipt_share_subject", v.business!.name), () => say(t("copied")))}><Icon d="share" className="size-5" />{t("action_share_receipt")}</Button>
        <PrintButton o={o} kind="receipt" label={t("print")} here={() => window.print()} />
      </div>
      <pre className="mx-auto w-fit max-w-full overflow-x-auto rounded-lg bg-white p-4 font-mono text-xs leading-snug whitespace-pre text-black">{text}</pre>
      {/* What the printer gets: the page itself is hidden (globals.css). */}
      {createPortal(<pre className="receipt-paper pos-print">{text}</pre>, document.body)}
    </div>
  );
}

/** Lines printed from this device before: the next slip shows them apart, so the kitchen does not make anything twice. Kept when the page is closed. */
const PRINTED = "delve_slips";

/** The order on paper for the kitchen, once something was sent. */
export function PrintOrder({ o, table, staff }: { o: Order; table?: string; staff?: string }) {
  const t = useT(), v = usePos(), now = useNow() + v.skew, [printed, setPrinted] = useState(() => kept<Printed>(PRINTED, {})), slip = slipText(o, table, staff, now, t, printed);
  if (!slip) return null;
  const print = () => {
    // The paper is made from the page, so the lines count as printed only when the dialog has closed.
    window.addEventListener("afterprint", () => { const all = Object.fromEntries(Object.entries({ ...kept<Printed>(PRINTED, {}), ...slip.marks }).slice(-2000)); keep(PRINTED, all); setPrinted(all); }, { once: true });
    window.print();
  };
  return <>
    <PrintButton o={o} kind="order" label={t("action_print_order")} here={print} />
    {createPortal(<pre className="receipt-paper slip-paper pos-print">{slip.text}</pre>, document.body)}
  </>;
}

/** Takes payments until nothing is left to pay, then shows the receipt. */
export function PayBox({ o, onClose }: { o: Order; onClose: () => void }) {
  const t = useT(), v = usePos(), title = useTitle(), table = v.tables.find((x) => x.id === o.tableId)?.name, [adding, setAdding] = useState(false);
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
  return <>
    <Modal title={title(o, table)} onClose={onClose} sticky><PayForm key={`${o.payments.length}:${balanceOf(o)}`} o={o} onClose={onClose} onAdd={() => setAdding(true)} /></Modal>
    {adding && <AddItems o={o} onClose={() => setAdding(false)} />}
  </>;
}

function PayForm({ o, onClose, onAdd }: { o: Order; onClose: () => void; onAdd: () => void }) {
  const t = useT(), v = usePos(), run = useRun(), left = balanceOf(o), methods = offeredMethods(v.business), nameOf = useMethodName();
  const [chosen, setMethod] = useState(methods[0].id), [text, setText] = useState(o.payments.length ? "" : String(left || "")), [ref, setRef] = useState(""), [off, setOff] = useState(false), [fresh, setFresh] = useState(true);
  // Switched off or removed while this is open: the cashier chooses again. Another method is never taken in its place.
  const pick = methods.find((m) => m.id === chosen), method = pick?.id, needsRef = !!pick?.needsRef, cash = method === "cash", amount = Number(text || 0);
  // After a part payment the amount starts empty: a second tap on the button must never take the rest.
  const [splitting, setSplitting] = useState(false), [parts, setParts] = useState<Record<string, { text: string; ref: string }>>({});
  const typed = (id: string) => ({ method: id, amount: Number(parts[id]?.text || 0), ref: parts[id]?.ref ?? "" });
  // One switched off after an amount was typed stays in sight: that part must never just drop out.
  const lost = Object.keys(parts).filter((id) => Number(parts[id].text) > 0 && !methods.some((m) => m.id === id)).map((id): SplitRow => ({ ...typed(id), needsRef: false, off: true }));
  const rows = [...methods.map((m): SplitRow => ({ ...typed(m.id), needsRef: m.needsRef })), ...lost], split = splitPay(rows, left);
  const over = !cash && amount > left, ready = !!pick && amount > 0 && !over && (!needsRef || !!ref.trim());
  // The first key replaces the suggested amount instead of adding to it.
  const key = (k: string) => { setText(k === "⌫" ? text.slice(0, -1) : ((n) => (n.length > 9 ? text : n))(((fresh ? "" : text) + k).replace(/^0+/, ""))); setFresh(false); };
  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-3">
        <div><p className="text-sm text-signal">{t("pay_balance_due")}</p><p className="tnum text-3xl font-semibold text-teal-hi">{formatTzs(left)}</p></div>
        <div className="flex flex-col items-end gap-1">{o.number > 0 && <Badge>{t("order_short", o.number)}</Badge>}
          {canPay(v.me!.role) && !o.payments.length && o.subtotal > 0 && <Button variant="ghost" className="min-h-12 text-teal-hi" onClick={() => setOff(true)}>{t("action_discount")}{o.discount > 0 && ` −${formatTzs(o.discount)}`}</Button>}
          {canPay(v.me!.role) && <Button variant="ghost" className="min-h-12 text-teal-hi" onClick={onAdd}>{t("action_add_item")}</Button>}</div>
      </div>
      {o.payments.map((p) => <p key={p.id} className="text-sm text-signal">✓ {nameOf(p.method)}{p.reference && ` (${p.reference})`} · {formatTzs(p.amount)}</p>)}
      {methods.length > 1 && <div className="flex gap-2"><Chip on={!splitting} onClick={() => setSplitting(false)}>{t("pay_one")}</Chip><Chip on={splitting} onClick={() => setSplitting(true)}>{t("pay_split")}</Chip></div>}
      {splitting ? <SplitRows rows={rows} left={left} onChange={(m, p) => setParts({ ...parts, [m]: { ...(parts[m] ?? { text: "", ref: "" }), ...p } })} /> : <>
      <div role="group" aria-label={t("pay_method")} className="flex flex-wrap gap-2">{methods.map(({ id: m }) => <Chip key={m} on={m === method} onClick={() => { setMethod(m); if (m !== "cash" && amount > left) { setText(String(left)); setFresh(true); } }}>{nameOf(m)}</Chip>)}</div>
      {needsRef && <label className="block space-y-1.5"><span className="text-sm font-medium">{t("pay_reference")}</span><input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} autoCapitalize="characters" autoComplete="off" className={INPUT} /><span className="block text-xs text-signal">{t("pay_reference_required")}</span></label>}
      <div><p className="text-sm text-signal">{t(cash ? "pay_cash_received" : "pay_amount")}</p><p className="tnum text-4xl font-semibold" aria-live="polite">{formatTzs(amount)}</p></div>
      {cash && <div className="grid grid-cols-3 gap-2">{[left, ...QUICK].map((n, i) => <Button key={i} className="tnum min-h-12" onClick={() => { setText(String(n)); setFresh(true); }}>{i ? n.toLocaleString("en-US") : t("pay_exact")}</Button>)}</div>}
      <div className="grid grid-cols-3 gap-2">{KEYS.map((k) => <button key={k} type="button" onClick={() => key(k)} aria-label={k === "⌫" ? t("pin_delete") : k} className="min-h-13 touch-manipulation rounded-xl border border-line bg-raised text-xl font-medium active:bg-teal/30">{k}</button>)}</div>
      </>}
      <div className="sticky bottom-0 -mx-5 -mb-5 space-y-2 border-t border-line bg-surface p-5 pt-3">
        {splitting ? <>
          <p aria-live="polite" className={cx("min-h-7 font-semibold", split.over ? "text-crit" : !split.given ? "text-signal" : split.remaining ? "text-warn" : "text-teal-hi", split.change > 0 && "text-xl")}>
            {split.over ? t("pay_err_split_over") : !split.given ? t("pay_split_hint") : split.change ? t("pay_change", formatTzs(split.change)) : split.remaining ? t("pay_remaining_after", formatTzs(split.remaining)) : t("pay_settles")}</p>
          <Button variant="primary" className={BIG} disabled={!split.ready} onClick={() => run(() => engine().paySplit(o.id, split.parts.map((r) => ({ method: r.method, amount: r.amount, reference: r.needsRef ? r.ref : "" }))))}>{t("pay_confirm")} {split.ready && formatTzs(split.given)}</Button>
        </> : <>
        <p className={cx("min-h-7 font-semibold", over ? "text-crit" : amount < left ? "text-warn" : "text-teal-hi", cash && amount > left && "text-xl")}>
          {!pick ? t("pay_err_method") : !amount ? t("pay_err_amount") : over ? t("pay_err_overpay") : amount > left ? t("pay_change", formatTzs(amount - left)) : amount < left ? t("pay_remaining_after", formatTzs(left - amount)) : t("pay_settles")}</p>
        <Button variant="primary" className={BIG} disabled={!ready} onClick={() => run(() => engine().pay(o.id, method!, amount, needsRef ? ref : ""))}>{t("pay_confirm")} {ready && formatTzs(amount)}</Button>
        </>}
        <Button variant="ghost" className="min-h-11 w-full" onClick={onClose}>{t("action_close")}</Button>
      </div>
      {off && <DiscountBox o={o} onClose={() => setOff(false)} />}
    </div>
  );
}

/** An amount for each way of paying. "Rest" fills in what the others leave open. */
function SplitRows({ rows, left, onChange }: { rows: SplitRow[]; left: number; onChange: (method: string, part: { text?: string; ref?: string }) => void }) {
  const t = useT(), nameOf = useMethodName(), given = rows.reduce((n, r) => n + r.amount, 0);
  return (
    <ul className="space-y-2.5">{rows.map((r) => {
      const rest = left - (given - r.amount), name = nameOf(r.method);
      return (
        <li key={r.method} className="space-y-1.5">
          <div className="flex items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-2"><span className="min-w-0 flex-1 font-medium break-words">{name}</span>
              <span className="w-36 shrink-0"><input inputMode="numeric" autoComplete="off" placeholder="0" value={r.amount ? r.amount.toLocaleString("en-US") : ""} onChange={(e) => onChange(r.method, { text: digits(e.target.value) })} className={cx(INPUT, "tnum text-right text-lg font-semibold")} /></span></label>
            <Button className="min-h-12 shrink-0" aria-label={`${t("pay_rest")}: ${name}`} disabled={r.off || rest <= 0 || rest === r.amount} onClick={() => onChange(r.method, { text: String(rest) })}>{t("pay_rest")}</Button>
          </div>
          {r.off && <p role="alert" className="text-sm text-crit">{t("pay_err_split_off")}</p>}
          {r.needsRef && r.amount > 0 && <input value={r.ref} onChange={(e) => onChange(r.method, { ref: e.target.value })} maxLength={60} autoCapitalize="characters" autoComplete="off" aria-label={`${name}: ${t("pay_reference")}`} placeholder={t("pay_reference")} className={INPUT} />}
        </li>
      );
    })}</ul>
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
