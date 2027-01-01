"use client";
// Closing a shift (SPEC §15). The waiter finishes every table and sends the sales to the cashier; the cashier confirms the waiters, counts the
// money beside what the system says, and closes. Online only: the server adds up what every device took.
import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { fmtDateTime, fmtTime, uuid } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { hasText } from "@/lib/pos/text";
import type { Order, ShiftClose, ShiftView } from "@/lib/types";
import { Button, cx, Loading, Notice } from "../ui";
import { Ask, AskText, BIG, engine, forgetScreens, Icon, IconButton, INPUT, Say, screensOf, State, Tzs, useKept, useMethodName, usePos, useT, useTitle } from "./kit";

const TITLE = "text-[1.75rem] leading-tight font-medium tracking-tight", digits = (s: string) => s.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10);
const errorKey = (bad: string) => (bad === "offline" ? "needs_internet" : hasText(`shift_err_${bad}`) ? `shift_err_${bad}` : "shift_err_generic");

// ---------- figures from the server, asked again whenever something changes at the till ----------
interface Fresh<V> { data: V | null; bad: string | null; reload: () => void }
export function useFresh<V>(path: string): Fresh<V> {
  const v = usePos(), [got, setGot] = useState<{ path: string; data: V } | null>(null), [bad, setBad] = useState<string | null>(null), turn = useRef(0);
  const reload = useCallback(async () => {
    const mine = ++turn.current, r = await engine().ask<V>(path);
    if (mine !== turn.current) return;
    if ("data" in r) { setGot({ path, data: r.data }); setBad(null); } else setBad(r.bad);
  }, [path]);
  const stamp = `${v.conn}|${v.pending}|${v.waiting.map((w) => w.id).join()}|${v.orders.length}|${v.orders.reduce((n, o) => Math.max(n, o.updatedAt), 0)}`;
  useEffect(() => { const id = setTimeout(() => void reload(), 150); return () => clearTimeout(id); }, [reload, stamp]);
  return { data: got?.path === path ? got.data : null, bad, reload };
}
export function Loaded<V>({ data, bad, reload, children }: Fresh<V> & { children: (data: V) => ReactNode }) {
  const t = useT(), problem = bad && <div className="space-y-3"><Notice tone="crit">{t(errorKey(bad))}</Notice><Button className="min-h-12" onClick={reload}>{t("action_try_again")}</Button></div>;
  return <>{problem}{data ? children(data) : !problem && <Loading label={t("loading_business")} />}</>;
}

/** What was counted against what was expected, in words as well as colour. */
export const Difference = ({ n }: { n: number }) => { const t = useT(); return <State className={cx("tnum text-sm whitespace-nowrap", n ? (n < 0 ? "text-crit" : "text-warn") : "text-teal-hi")}>{n ? t(n < 0 ? "shift_short" : "shift_over", formatTzs(Math.abs(n))) : t("shift_exact")}</State>; };
/** A closed count: each method that did not agree, or that all did. */
export function Differences({ off = {} }: { off?: Record<string, number> }) {
  const nameOf = useMethodName(), l = Object.entries(off);
  return l.length ? <span className="block">{l.map(([m, n]) => <span key={m} className="block text-sm">{nameOf(m)} <Difference n={n} /></span>)}</span> : <Difference n={0} />;
}
/** Work that is only on this device would be missing from the figures. */
const useUnsent = () => { const v = usePos(); return v.pending > 0 || v.failed.length > 0; };

function Methods({ by }: { by: Record<string, number> }) {
  const nameOf = useMethodName();
  return <ul className="divide-y divide-line">{Object.entries(by).filter(([, n]) => n).map(([m, n]) => <li key={m} className="flex justify-between gap-3 py-2"><span className="min-w-0 break-words text-signal">{nameOf(m)}</span><span className="tnum font-medium whitespace-nowrap">{formatTzs(n)}</span></li>)}</ul>;
}

/** After closing: the next person needs this device. */
function Closed({ children }: { children?: ReactNode }) {
  const t = useT(), [busy, setBusy] = useState(false), [err, setErr] = useState(false);
  const leave = async () => { const mine = screensOf(); setBusy(true); setErr(false); if (await engine().logout()) forgetScreens(mine); else { setBusy(false); setErr(true); } };
  return (
    <section className="card space-y-4 p-5">
      <p className="flex items-center gap-3"><span className="accent-fill grid size-11 shrink-0 place-items-center rounded-full"><Icon d="check" /></span><span><span className="block text-xl font-medium">{t("shift_closed")}</span><span className="text-signal">{t("shift_closed_text")}</span></span></p>
      {children}{err && <Notice tone="crit">{t("err_offline")}</Notice>}
      <Button variant="primary" className={BIG} busy={busy} onClick={leave}><Icon d="out" className="size-5" />{t("action_logout")}</Button>
    </section>
  );
}

// ---------- waiter ----------
export function WaiterShift({ onBack, onOrder }: { onBack: () => void; onOrder: (o: Order) => void }) {
  const t = useT(), f = useFresh<ShiftView>("/shift");
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><div className="mx-auto max-w-xl space-y-4 px-4 pt-2 pb-8">
      <div className="-ml-3 flex items-center"><IconButton icon="back" label={t("back_to_tables")} onClick={onBack} /><h1 className={TITLE}>{t("tab_shift")}</h1></div>
      <Loaded {...f}>{(d) => <WaiterForm d={d} reload={f.reload} onOrder={onOrder} />}</Loaded>
    </div></div>
  );
}
function WaiterForm({ d, reload, onOrder }: { d: ShiftView; reload: () => void; onOrder: (o: Order) => void }) {
  const t = useT(), v = usePos(), say = useContext(Say), title = useTitle(), unsent = useUnsent(), [id] = useState(uuid), [busy, setBusy] = useState(false), last = d.last;
  const send = async () => {
    setBusy(true);
    const r = await engine().ask<ShiftClose>("/shift", { id: last?.id === id ? uuid() : id, seen: d.byMethod });
    setBusy(false); if ("bad" in r) say(t(errorKey(r.bad)), true); reload();
  };
  return <>
    {last?.status === "waiting" && <section className="card space-y-3 p-5"><State className="text-lg text-warn">{t("shift_waiting")}</State><p className="flex items-baseline justify-between gap-3"><span>{t("bills_n", last.sales)}</span><Tzs n={last.total} className="text-3xl" /></p><Methods by={last.byMethod} /></section>}
    {last?.status === "returned" && <Notice tone="crit"><strong>{t("shift_returned", last.byName ?? "")}</strong>{last.reply && ` ${last.reply}`}</Notice>}
    {last?.status === "confirmed" && !d.sales && !d.open.length && <Closed><p className="text-signal">{t("shift_confirmed", last.byName ?? "", fmtTime(last.byAt ?? last.at))} {t("bills_n", last.sales)}, {formatTzs(last.total)}.</p></Closed>}
    {d.open.length > 0 && (
      <section className="card p-5"><h2 className="text-lg font-medium text-warn">{t("shift_open_title")}</h2><p className="mb-2 text-sm text-signal">{t("shift_open_hint")}</p>
        <ul className="divide-y divide-line">{d.open.map((o) => { const here = v.orders.find((x) => x.id === o.id); return (
          <li key={o.id}><button type="button" disabled={!here} onClick={() => here && onOrder(here)} className="flex min-h-15 w-full items-center gap-3 py-2 text-left active:bg-tint"><span className="min-w-0 flex-1"><span className="block font-semibold">{title(o as unknown as Order, o.tableName)}</span><span className="text-sm text-signal">{t("order_short", o.number)} · {t(o.status === "billing" ? "table_billing" : "status_open")}</span></span><Tzs n={o.total} /><Icon d="next" className="size-5 text-signal" /></button></li>
        ); })}</ul></section>
    )}
    {(d.sales > 0 || d.open.length > 0 || !last) && (
      <section className="card space-y-3 p-5">
        <div><h2 className="text-lg font-medium">{t("shift_my_sales")}</h2><p className="text-sm text-signal">{d.since ? t("shift_since", fmtDateTime(d.since)) : t("shift_nothing")}</p></div>
        {d.sales > 0 && <><p className="flex items-baseline justify-between gap-3"><span>{t("bills_n", d.sales)}</span><Tzs n={d.total} className="text-3xl" /></p><Methods by={d.byMethod} /></>}
        <p className="text-sm text-signal">{t("shift_waiter_hint")}</p>
        {unsent && <Notice>{t("shift_unsent")}</Notice>}
        <Button variant="primary" className={BIG} busy={busy} disabled={!d.sales || d.open.length > 0 || unsent || last?.status === "waiting"} onClick={send}>{t("action_shift_send")}</Button>
      </section>
    )}
  </>;
}

// ---------- cashier ----------
export function CashierShift() {
  const t = useT(), f = useFresh<ShiftView>("/shift"), [done, setDone] = useState<ShiftClose | null>(null);
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain"><div className="mx-auto max-w-2xl space-y-4 px-4 pt-4 pb-8">
      <h1 className={TITLE}>{t("tab_shift")}</h1>
      {done ? <Closed><p className="flex flex-wrap items-baseline justify-between gap-3"><Tzs n={done.total} className="text-3xl" /><Differences off={done.off} /></p><Methods by={done.byMethod} />
        <p className="flex justify-between gap-3 border-t border-line pt-3"><span>{t("shift_take_out")}</span><span className="tnum font-semibold whitespace-nowrap">{formatTzs((done.counted?.cash ?? 0) - (done.left ?? 0))}</span></p></Closed>
        : <Loaded {...f}>{(d) => <>{d.waiting.length > 0 && <Waiters list={d.waiting} reload={f.reload} />}<Count d={d} reload={f.reload} onDone={setDone} /></>}</Loaded>}
    </div></div>
  );
}

function Waiters({ list, reload }: { list: ShiftClose[]; reload: () => void }) {
  const t = useT(), say = useContext(Say), [busy, setBusy] = useState<string | null>(null), [back, setBack] = useState<ShiftClose | null>(null);
  const answer = async (c: ShiftClose, action: "confirm" | "return", reason?: string) => { setBusy(c.id); const r = await engine().ask(`/shift/${c.id}`, { action, reason }); setBusy(null); if ("bad" in r) say(t(errorKey(r.bad)), true); reload(); };
  return (
    <section className="card p-5"><h2 className="text-lg font-medium">{t("shift_waiters")}</h2><p className="text-sm text-signal">{t("shift_waiters_hint")}</p>
      <ul className="divide-y divide-line">{list.map((c) => (
        <li key={c.id} className="space-y-2 py-4 last:pb-0">
          <p className="flex items-baseline justify-between gap-3"><span className="min-w-0"><span className="block text-lg font-semibold break-words">{c.staffName}</span><span className="text-sm text-signal">{t("bills_n", c.sales)} · {c.since ? `${fmtTime(c.since)} – ` : ""}{fmtTime(c.at)}</span></span><Tzs n={c.total} className="text-2xl" /></p>
          <Methods by={c.byMethod} />
          <div className="grid grid-cols-2 gap-2"><Button className="min-h-12" disabled={busy === c.id} onClick={() => setBack(c)}>{t("action_shift_return")}</Button><Button variant="primary" className="min-h-12" busy={busy === c.id} onClick={() => answer(c, "confirm")}>{t("action_shift_confirm")}</Button></div>
        </li>
      ))}</ul>
      {back && <AskText title={`${t("action_shift_return")}: ${back.staffName}`} label={t("shift_return_reason")} action={t("action_shift_return")} required onSave={(r) => void answer(back, "return", r)} onClose={() => setBack(null)} />}
    </section>
  );
}

interface Typed { id: string; float?: string; left: string; note: string; counted: Record<string, string> }
function Count({ d, reload, onDone }: { d: ShiftView; reload: () => void; onDone: (c: ShiftClose) => void }) {
  const t = useT(), say = useContext(Say), nameOf = useMethodName(), unsent = useUnsent(), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  // Kept while the cashier looks something up in another section, or the page is closed.
  const [kept, setForm] = useKept<Typed | null>("count", null), [fresh] = useState<Typed>(() => ({ id: uuid(), left: "", note: "", counted: {} })), form = kept ?? fresh, set = (p: Partial<Typed>) => setForm({ ...form, ...p });
  const float = Number(form.float ?? d.float), left = Number(form.left || 0), sales = d.byMethod.cash ?? 0;
  const rows = ["cash", ...Object.keys(d.byMethod).filter((m) => m !== "cash" && d.byMethod[m])].map((m) => ({ m, expected: (d.byMethod[m] ?? 0) + (m === "cash" ? float : 0), text: form.counted[m] ?? "" }));
  const all = rows.every((r) => r.text !== ""), cash = Number(form.counted.cash || 0), tooMuch = all && left > cash, difference = rows.reduce((n, r) => n + Number(r.text) - r.expected, 0);
  const close = async () => {
    setBusy(true);
    const r = await engine().ask<ShiftClose>("/shift", { id: form.id, seen: d.byMethod, float, counted: Object.fromEntries(rows.map((x) => [x.m, Number(x.text)])), left, note: form.note });
    setBusy(false);
    if ("data" in r) { setForm(null); return onDone(r.data); }
    say(t(errorKey(r.bad)), true); reload();
  };
  // The answer was lost, but the closing had arrived.
  useEffect(() => { if (d.last?.id === form.id) { setForm(null); onDone(d.last); } });
  const amount = (value: string, label: string, onChange: (s: string) => void, bad?: boolean) => <input inputMode="numeric" autoComplete="off" aria-label={label} aria-invalid={bad} placeholder="–" value={value === "" ? "" : Number(value).toLocaleString("en-US")} onChange={(e) => onChange(digits(e.target.value))} className={cx(INPUT, "tnum text-right text-lg font-semibold aria-invalid:border-crit")} />;
  const field = "flex items-center justify-between gap-4", half = "w-38 shrink-0";
  return (
    <section className="card space-y-5 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4"><div><h2 className="text-lg font-medium">{t("shift_count_title")}</h2><p className="text-sm text-signal">{d.since ? `${t("bills_n", d.sales)} · ${t("shift_since", fmtDateTime(d.since))}` : t("shift_nothing")}</p></div><Tzs n={d.total} className="text-2xl" /></div>
      <label className={field}><span>{t("shift_float")}</span><span className={half}>{amount(form.float ?? String(d.float), t("shift_float"), (s) => set({ float: s || "0" }))}</span></label>
      <div>
        <p className="border-t border-line pt-4 text-sm text-signal">{t("shift_count_hint")}</p>
        <ul className="divide-y divide-line">{rows.map((r) => (
          <li key={r.m} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-4">
            <div className="min-w-32 flex-1"><p className="text-lg font-semibold break-words">{nameOf(r.m)}</p>{r.text !== "" && <Difference n={Number(r.text) - r.expected} />}</div>
            <div className="ml-auto flex items-end gap-4"><div className="text-right"><p className="text-sm text-signal">{t("shift_system")}</p><p className="tnum grid min-h-12 items-center text-lg font-semibold whitespace-nowrap">{r.expected.toLocaleString("en-US")}</p></div>
              <div className={half}><p className="text-right text-sm text-signal">{t("shift_counted")}</p>{amount(r.text, `${t("shift_counted")}: ${nameOf(r.m)}`, (s) => set({ counted: { ...form.counted, [r.m]: s } }))}</div></div>
            {r.m === "cash" && float > 0 && <p className="w-full text-sm text-signal">{t("shift_with_float", formatTzs(float), formatTzs(sales))}</p>}
          </li>
        ))}</ul>
      </div>
      {/* With amounts missing in one place and over in another, the sum would say less than the lines above. */}
      {all && (difference !== 0 || rows.every((r) => Number(r.text) === r.expected)) && <div className={cx("flex flex-wrap items-center justify-between gap-x-4 rounded-2xl px-4 py-3", difference < 0 ? "bg-crit/10" : difference ? "bg-warn/10" : "bg-tint")}><span className="font-medium">{t("total")}</span><Difference n={difference} /></div>}
      <div className="space-y-1.5"><label className={field}><span>{t("shift_left")}</span><span className={half}>{amount(form.left, t("shift_left"), (s) => set({ left: s }), tooMuch)}</span></label>
        {tooMuch ? <p role="alert" className="text-sm text-crit">{t("shift_left_error")}</p> : all && <p className="flex justify-between gap-4 text-signal"><span>{t("shift_take_out")}</span><span className="tnum font-medium whitespace-nowrap">{formatTzs(cash - left)}</span></p>}</div>
      <label className="block space-y-1.5"><span className="text-sm font-medium">{t("shift_note")}</span><input value={form.note} onChange={(e) => set({ note: e.target.value })} maxLength={300} className={INPUT} /></label>
      {d.waiting.length > 0 && <Notice>{t("shift_err_waiters_waiting")}</Notice>}{unsent && <Notice>{t("shift_unsent")}</Notice>}
      <Button variant="primary" className={BIG} busy={busy} disabled={!all || tooMuch || unsent || d.waiting.length > 0} onClick={() => setSure(true)}>{t("action_shift_close")}</Button>
      {sure && <Ask title={t("action_shift_close")} text={t("shift_close_text")} action={t("action_shift_close")} onYes={() => void close()} onClose={() => setSure(false)} />}
    </section>
  );
}
