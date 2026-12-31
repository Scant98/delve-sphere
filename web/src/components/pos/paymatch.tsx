"use client";
import { useContext, useEffect, useRef, useState } from "react";
import { formatTzs } from "@/lib/money";
import { fmtTime } from "@/lib/client";
import { balanceOf, payCode } from "@/lib/pos/ops";
import { hasText } from "@/lib/pos/text";
import type { MoneyIn, MoneyView, Order, PayRequest } from "@/lib/types";
import { useNow } from "../store";
import { Button, Modal } from "../ui";
import { BIG, engine, INPUT, Note, Say, tag, useAge, usePos, useRun, useT, useTitle } from "./kit";

/** Money the provider reported. Only for a business that is connected to one, and only with a connection. */
export function useReceived(): MoneyView | null {
  const v = usePos(), on = !!v.business?.confirms && v.conn === "live", [money, set] = useState<MoneyView | null>(null);
  useEffect(() => { if (!on) return; let off = false; void engine().received().then((m) => { if (m && !off) set(m); }); return () => { off = true; }; }, [on, v.money]);
  return on ? money : null;
}
function useMatch() {
  const t = useT(), say = useContext(Say), [busy, setBusy] = useState<string | null>(null);
  return { busy, match: async (m: MoneyIn, orderId: string) => {
    setBusy(m.id);
    const no = await engine().match(m.id, orderId), text = no && [`pm_err_${no}`, `err_cmd_${no}`].find(hasText);
    setBusy(null); say(no ? t(no === "network" ? "err_offline" : text || "err_cmd_generic") : t("pm_done"), !!no);
    return !no;
  } };
}
const Line = ({ m }: { m: MoneyIn }) => { const t = useT(); return <div className="min-w-0"><p className="tnum text-lg font-semibold">{formatTzs(m.amount)}</p><p className="text-sm break-words text-signal">{[t(`method_${m.method}`), m.reference, m.payer, fmtTime(m.at)].filter(Boolean).join(" · ")}</p></div>; };

/** What the customer was asked for. It is not on the bill until the money is confirmed. */
export function Asked({ o }: { o: Order }) {
  const t = useT();
  const box = useRef<HTMLElement>(null), many = o.requests?.length ?? 0;
  useEffect(() => { if (many) box.current?.scrollIntoView({ block: "nearest" }); }, [many]);   // the form below is long, and this is what matters now
  return o.requests?.length ? <section ref={box} className="space-y-2"><h3 className="font-semibold text-warn">{t("pm_title")}</h3>{o.requests.map((r) => <Request key={r.id} o={o} r={r} />)}</section> : null;
}
function Request({ o, r }: { o: Order; r: PayRequest }) {
  const t = useT(), v = usePos(), run = useRun(), age = useAge(), now = useNow() + v.skew, auto = !!v.business?.confirms, [typing, setTyping] = useState(false), [ref, setRef] = useState("");
  return (
    <div className="rounded-xl border border-warn bg-warn/10 p-3">
      <div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{t(`method_${r.method}`)}</p>{auto && <p className="tnum text-lg font-semibold">{t("pm_account", payCode(r.id))}</p>}</div>
        <div className="shrink-0 text-right"><p className="tnum text-lg font-semibold whitespace-nowrap">{formatTzs(r.amount)}</p><p className="text-sm text-signal">{t("pm_since", age(Math.max(0, now - r.createdAt)))}</p></div></div>
      <p className="my-2 text-sm text-signal">{t(auto ? "pm_auto" : "pm_hand")}</p>
      {typing ? (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (ref.trim()) run(() => engine().pay(o.id, r.method, r.amount, ref, r.id)); }}>
          <label className="block space-y-1.5"><span className="text-sm font-medium">{t("pm_code")}</span><input autoFocus value={ref} onChange={(e) => setRef(e.target.value)} maxLength={60} autoCapitalize="characters" autoComplete="off" className={INPUT} /></label>
          <div className="grid grid-cols-2 gap-2"><Button className="min-h-12" onClick={() => setTyping(false)}>{t("action_cancel")}</Button><Button type="submit" variant="primary" className="min-h-12" disabled={!ref.trim()}>{t("pay_confirm")}</Button></div>
        </form>
      ) : <div className="grid grid-cols-2 gap-2"><Button className="min-h-12" onClick={() => run(() => engine().unask(o.id, r.id))}>{t("pm_cancel")}</Button><Button className="min-h-12" onClick={() => setTyping(true)}>{t("pm_confirm")}</Button></div>}
    </div>
  );
}

/** Money that came without this bill's number, and fits it. A person decides: the same amount may be for another bill. */
export function ForThisBill({ o, money }: { o: Order; money?: MoneyView | null }) {
  const t = useT(), { busy, match } = useMatch(), wanted = (m: MoneyIn) => (o.requests?.some((r) => r.method === m.method && r.amount === m.amount) ? 0 : 1);
  const l = o.number ? (money?.waiting ?? []).filter((m) => m.amount <= balanceOf(o)).sort((a, b) => wanted(a) - wanted(b) || b.at - a.at).slice(0, 5) : [];
  if (!l.length) return null;
  return <section className="rounded-xl border border-line p-3"><h3 className="mb-1 font-semibold">{t("pm_here")}</h3><ul className="divide-y divide-line">{l.map((m) => <li key={m.id} className="flex items-center justify-between gap-3 py-2"><Line m={m} /><Button className="min-h-12 shrink-0" busy={busy === m.id} disabled={!!busy} onClick={() => void match(m, o.id)}>{t("pm_take")}</Button></li>)}</ul></section>;
}

/** On the counter: how many payments wait for a bill, and the list to put them on one. */
export function MoneyBanner({ money, orders }: { money: MoneyView | null; orders: Order[] }) {
  const t = useT(), v = usePos(), title = useTitle(), { busy, match } = useMatch(), [open, setOpen] = useState(false), [pick, setPick] = useState<string | null>(null), l = money?.waiting ?? [], m = l.find((x) => x.id === pick);
  if (!l.length) return null;
  const fit = m ? orders.filter((o) => balanceOf(o) >= m.amount).sort((a, b) => Number(balanceOf(b) === m.amount) - Number(balanceOf(a) === m.amount) || b.createdAt - a.createdAt) : [];
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-13 w-full items-center justify-between gap-3 border-b border-warn bg-warn/15 px-4 text-left font-semibold text-warn"><span>{t("pm_banner", l.length)}</span><span className="tnum whitespace-nowrap">{formatTzs(l.reduce((n, x) => n + x.amount, 0))}</span></button>
      {open && (
        <Modal title={t(m ? "pm_choose" : "pm_here")} onClose={() => { setOpen(false); setPick(null); }}>
          {m ? <div className="space-y-3"><Line m={m} />
            {fit.length ? <ul className="space-y-2">{fit.map((o) => <li key={o.id}><Button className="min-h-14 w-full justify-between" disabled={!!busy} busy={busy === m.id} onClick={() => void match(m, o.id).then((ok) => { if (ok) setPick(null); })}><span>{title(o, v.tables.find((x) => x.id === o.tableId)?.name)} · {t("order_short", tag(o))}</span><span className="tnum">{formatTzs(balanceOf(o))}</span></Button></li>)}</ul> : <Note>{t("pm_none")}</Note>}
            <Button variant="ghost" className={BIG} onClick={() => setPick(null)}>{t("action_back")}</Button></div>
            : <ul className="divide-y divide-line">{l.map((x) => <li key={x.id} className="flex items-center justify-between gap-3 py-2.5"><Line m={x} /><Button className="min-h-12 shrink-0" onClick={() => setPick(x.id)}>{t("pm_pick")}</Button></li>)}</ul>}
        </Modal>
      )}
    </>
  );
}
