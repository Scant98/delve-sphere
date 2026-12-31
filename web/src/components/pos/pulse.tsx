"use client";
import { useContext, useState } from "react";
import { fmtTime } from "@/lib/client";
import { isClosed } from "@/lib/pos/ops";
import { cooks, delaysNow, estimate, outdated, sooner, STEP, type Estimate } from "@/lib/pos/pulse";
import type { KitchenDelay, Order } from "@/lib/types";
import { useNow } from "../store";
import { Button, cx, Modal } from "../ui";
import { BIG, Chip, engine, Say, tag, usePos, useRun, useT, useTitle } from "./kit";
import { share } from "./pay";

const span = (e: { from: number; to: number }) => `${fmtTime(e.from)}–${fmtTime(e.to)}`;
const n1 = (n: number) => String(Math.round(n * 10) / 10);
const useDelayName = () => { const t = useT(), v = usePos(); return (d: KitchenDelay) => (d.categoryId && v.categories.find((c) => c.id === d.categoryId)?.name) || t("kp_whole"); };
function useKitchen() { const v = usePos(), now = useNow() + v.skew; return { orders: v.orders, products: v.products, business: v.business!, now }; }

/** What the time is made of, so nobody has to believe a number. */
function Why({ e }: { e: Estimate }) {
  const t = useT(), name = useDelayName();
  return (
    <ul className="space-y-1 text-sm text-signal">
      <li>{t("kp_why_base", n1(e.base))}</li>
      <li>{t("kp_why_queue", e.ahead, e.own, n1(e.per * (e.ahead + e.own)))}</li>
      {e.delay && <li className="font-medium text-warn">{t("kp_why_delay", name(e.delay), e.delay.minutes)}</li>}
      {e.behind > 0 && <li className="font-medium text-warn">{t("kp_why_behind", e.behind)}</li>}
    </ul>
  );
}

/** Before sending: what to tell the guest if this goes to the kitchen now. */
export function Quote({ items, o }: { items: { productId: string; qty: number }[]; o?: Order }) {
  const t = useT(), k = useKitchen(), e = items.length ? estimate(k, o ?? null, items) : null;
  return e && <p className="text-sm text-signal">{t("kp_quote")} <strong className="tnum text-mist">{span(e)}</strong>{e.delay && <span className="text-warn"> · {t("kp_delayed")}</span>}</p>;
}

/** The estimate beside the time the guest was told. The guest's time changes only when a person says so. */
export function PulseBox({ o }: { o: Order }) {
  const t = useT(), k = useKitchen(), run = useRun(), say = useContext(Say), e = o.delivery ? null : estimate(k, o), p = o.promise, late = outdated(o, e), early = sooner(o, e), [why, setWhy] = useState(false), [shift, setShift] = useState(0);
  if (!e && !(p && !isClosed(o))) return null;
  const next = e && { from: e.from + shift * STEP, to: e.to + shift * STEP }, ask = !!e && (!p || late || early);
  const text = next ? (p ? t(late ? "kp_msg_late" : "kp_msg_early", span(next)) : t("kp_msg_first", span(next))) : "";
  const tell = () => { if (next && run(() => engine().promise(o.id, next.from, next.to), "kp_told")) setShift(0); };
  return (
    <section aria-label={t("kp_title")} className={cx("rounded-xl border px-4 py-3", late ? "border-warn bg-warn/10" : "border-line bg-surface")}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        {p ? <p>{t("kp_promised")} <strong className="tnum text-lg">{span(p)}</strong></p> : <p className="text-signal">{t("kp_not_told")}</p>}
        {e && (ask ? <p className={late ? "font-medium text-warn" : ""}>{t(p ? "kp_now" : "kp_estimate")} <strong className="tnum text-lg">{span(e)}</strong></p> : <p className="text-sm text-teal-hi">{t("kp_on_time")}</p>)}
      </div>
      {late && <p role="alert" className="mt-1 font-medium text-warn">{t("kp_needs")}</p>}
      {e && <button type="button" aria-expanded={why} onClick={() => setWhy(!why)} className="min-h-11 text-sm font-medium text-teal-hi underline underline-offset-4">{t("kp_why")}</button>}
      {e && why && <div className="mb-3"><Why e={e} /></div>}
      {ask && next && <>
        <div className="mb-2 flex items-center gap-2"><Button className="min-h-12 min-w-14" onClick={() => setShift(shift - 1)} disabled={next.to - STEP <= k.now} aria-label={t("kp_minus")}>−5</Button><p className="tnum flex-1 text-center text-xl font-semibold" aria-live="polite">{span(next)}</p><Button className="min-h-12 min-w-14" onClick={() => setShift(shift + 1)} aria-label={t("kp_plus")}>+5</Button></div>
        <div className="grid grid-cols-2 gap-2"><Button className="min-h-12" onClick={() => void share(text, t("kp_title"), () => say(t("copied")))}>{t("kp_share")}</Button><Button variant="primary" className="min-h-12" onClick={tell}>{t(p ? "kp_tell_new" : "kp_tell")}</Button></div>
      </>}
    </section>
  );
}

/** The same on one line, for a phone: the order below needs the room. */
export function PulseLine({ o }: { o: Order }) {
  const t = useT(), k = useKitchen(), [open, setOpen] = useState(false), e = o.delivery ? null : estimate(k, o), p = o.promise, late = outdated(o, e);
  if (!e && !(p && !isClosed(o))) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cx("flex min-h-13 w-full items-center justify-between gap-3 rounded-xl border px-4 py-1.5 text-left", late ? "border-warn bg-warn/10" : "border-line bg-surface")}>
        <span className="min-w-0 text-sm leading-tight"><span className={late ? "font-semibold text-warn" : "text-signal"}>{t(late ? "kp_needs" : p ? "kp_promised" : "kp_not_told")}</span></span>
        <span className={cx("tnum font-semibold whitespace-nowrap", late && "text-warn")}>{span(late || !p ? e! : p)}</span><span aria-hidden className="text-teal-hi">›</span>
      </button>
      {open && <Modal title={t("kp_title")} onClose={() => setOpen(false)}><PulseBox o={o} /></Modal>}
    </>
  );
}

/** On the tables and at the counter: whose time no longer holds. */
export function PulseAlert({ onOpen }: { onOpen: (o: Order) => void }) {
  const t = useT(), v = usePos(), k = useKitchen(), title = useTitle();
  const l = v.business?.pulse ? v.orders.filter((o) => o.promise && !o.delivery && outdated(o, estimate(k, o))) : [];
  if (!l.length) return null;
  return <div role="status" className="flex flex-wrap items-center gap-2 rounded-xl border border-warn bg-warn/10 px-4 py-2"><p className="font-semibold text-warn">{t("kp_alert", l.length)}</p>{l.map((o) => <Button key={o.id} className="min-h-12" onClick={() => onOpen(o)}>{o.type === "dine_in" ? title(o, v.tables.find((x) => x.id === o.tableId)?.name) : `${o.customerName ?? title(o)} ${t("order_short", tag(o))}`}</Button>)}</div>;
}

/** On the ticket: when the guest expects it. */
export function PromiseMark({ o, now }: { o: Order; now: number }) {
  const t = useT();
  return o.promise ? <p className={cx("tnum text-sm font-semibold", now > o.promise.to ? "text-crit" : "text-teal-hi")}>{t("kp_ticket", fmtTime(o.promise.to))}</p> : null;
}

/** The kitchen says it is behind; every waiter's estimate moves, and each guest's time waits for a person. */
export function DelayButton() {
  const t = useT(), v = usePos(), say = useContext(Say), name = useDelayName(), now = useNow() + v.skew, [open, setOpen] = useState(false), [cat, setCat] = useState<string | undefined>(), [busy, setBusy] = useState(false);
  if (!v.business?.pulse) return null;
  const on = delaysNow(v.business, now), cooked = cooks(v.products), cats = v.categories.filter((c) => v.products.some((p) => p.categoryId === c.id && cooked(p.id))), current = on.find((d) => d.categoryId === cat)?.minutes ?? 0;
  const set = async (m: number) => { setBusy(true); const ok = await engine().delay(cat, m); setBusy(false); if (ok) setOpen(false); say(t(ok ? (m ? "kp_delay_saved" : "kp_delay_off") : "err_offline"), !ok); };
  return (
    <>
      <Button className={cx("mb-3 min-h-12", on.length > 0 && "border-warn text-warn")} onClick={() => { setCat(on[0]?.categoryId); setOpen(true); }}>{on.length ? on.map((d) => `${name(d)} +${d.minutes} min`).join(", ") : t("kp_behind")}</Button>
      {open && (
        <Modal title={t("kp_behind")} onClose={() => setOpen(false)}>
          <div className="space-y-4">
            <p className="text-signal">{t("kp_behind_help")}</p>
            <div role="group" aria-label={t("kp_station")} className="flex flex-wrap gap-2"><Chip on={!cat} onClick={() => setCat(undefined)}>{t("kp_whole")}</Chip>{cats.map((c) => <Chip key={c.id} on={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</Chip>)}</div>
            <div className="grid grid-cols-4 gap-2">{[5, 10, 15, 20, 30, 40, 50, 60].map((m) => <Button key={m} disabled={busy} variant={m === current ? "primary" : "secondary"} className="tnum min-h-14" onClick={() => void set(m)}>+{m}</Button>)}</div>
            {current > 0 && <Button className={BIG} busy={busy} onClick={() => void set(0)}>{t("kp_ontime")}</Button>}
          </div>
        </Modal>
      )}
    </>
  );
}
