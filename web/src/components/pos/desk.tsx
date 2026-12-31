"use client";
// Service Desk in the till: a guest's problem, who has it, and what to say. The words are drafts from fixed rules; a person reads and sends them.
import { useContext, useRef, useState } from "react";
import { fmtTime, uuid } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { draft, LATE, summary } from "@/lib/pos/desk";
import { isManager } from "@/lib/pos/ops";
import { hasText, translator } from "@/lib/pos/text";
import { FIXES, ISSUE_KINDS, type Issue, type Order } from "@/lib/types";
import { useNow } from "../store";
import { Badge, Button, cx, Modal } from "../ui";
import { Chip, engine, IconButton, INPUT, Say, useAge, usePos, useT } from "./kit";

const WORDS = { en: translator("en"), sw: translator("sw") };
export const issueName = (i: Issue, t: ReturnType<typeof useT>) => `${i.table ? t("table_title", i.table) : i.orderNumber ? t("order_short", i.orderNumber) : t("ch_guest")}: ${t(`hd_k_${i.kind}`)}`;
export function useIssueWhy() { const t = useT(), say = useContext(Say); return (c: string) => say(t(c === "network" ? "err_offline" : [`hd_err_${c}`, `ch_err_${c}`, `err_cmd_${c}`].find(hasText) ?? "err_cmd_generic"), true); }

export function IssueRow({ i, onClick }: { i: Issue; onClick: () => void }) {
  const t = useT(), v = usePos(), age = useAge(), now = useNow() + v.skew, late = i.status === "open" && now - i.at > LATE;
  return (
    <li><button type="button" onClick={onClick} className={cx("flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border px-4 py-2 text-left", late ? "border-crit bg-crit/10" : i.status === "open" ? "border-warn bg-warn/10" : "border-line bg-raised")}>
      <span className="min-w-0"><span className="block font-semibold">{issueName(i, t)}</span><span className="block truncate text-sm text-signal">{i.owner ? t("hd_with", i.owner.name) : t("hd_nobody")}{i.item && ` · ${i.item}`}</span></span>
      <span className="shrink-0 text-right text-sm"><span className={cx("block font-medium", late ? "text-crit" : i.status === "open" ? "text-warn" : "text-signal")}>{t(`hd_st_${i.status}`)}</span><span className="tnum text-signal">{age(Math.max(0, now - i.at))}</span></span></button></li>
  );
}

/** One problem: the facts, who has it, a drafted answer, and how it was put right. */
export function IssueCard({ i, onChange, onChat, onOrder, onPay }: { i: Issue; onChange: () => void; onChat?: () => void; onOrder?: (id: string) => void; onPay?: (id: string) => void }) {
  const t = useT(), v = usePos(), say = useContext(Say), why = useIssueWhy(), now = useNow() + v.skew, me = v.me!, here = i.orderId || !i.tableId ? [] : v.orders.filter((x) => x.tableId === i.tableId && (x.status === "open" || x.status === "billing")),
    // The guest's page may show no bill yet. Staff see the table's own when there is only one, so it cannot be somebody else's.
    o: Order | undefined = i.orderId ? v.orders.find((x) => x.id === i.orderId) : here.length === 1 ? here[0] : undefined, open = i.status === "open" || i.status === "working";
  const [text, setText] = useState<string | null>(null), [busy, setBusy] = useState(false), [ask, setAsk] = useState<"solve" | "give" | null>(null), id = useRef(uuid()), words = text ?? draft(i, WORDS[i.lang]);
  const post = async (path: string, body: unknown) => { setBusy(true); const r = await engine().talk("POST", path, body); setBusy(false); if (r.code) why(r.code); else onChange(); return !r.code; };
  const reply = async () => { if (await post(`/chat/${i.thread}/messages`, { id: id.current, text: words.trim() })) { id.current = uuid(); setText(null); say(t("hd_sent")); } };
  const crew = v.staff.filter((s) => s.active && ["waiter", "cashier", "manager", "owner"].includes(s.role));
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between gap-3"><h3 className="text-lg font-semibold">{issueName(i, t)}</h3><Badge tone={i.status === "open" ? "warn" : i.status === "working" ? "teal" : "neutral"}>{t(i.happy ? "hd_happy" : `hd_st_${i.status}`)}</Badge></div>
      {i.text && <p className="rounded-xl bg-raised px-4 py-3">“{i.text}”</p>}
      <div className="flex flex-wrap items-center gap-2"><p className="mr-auto">{i.owner ? t("hd_with", i.owner.name) : t("hd_nobody")}</p>
        {open && i.owner?.id !== me.id && <Button className="min-h-12" disabled={busy} onClick={() => void post(`/issues/${i.id}/owner`, { staffId: me.id })}>{t("hd_take")}</Button>}
        {open && isManager(me.role) && crew.length > 1 && <Button className="min-h-12" disabled={busy} onClick={() => setAsk("give")}>{t("hd_give")}</Button>}</div>
      <section className="rounded-xl bg-raised px-4 py-3"><h4 className="text-sm text-signal">{t("hd_summary")}</h4><ul className="mt-1 space-y-1">{summary(i, o, t, formatTzs, now).map((x, n) => <li key={n}>{x}</li>)}</ul></section>
      <div className="flex flex-wrap gap-2">{o && onOrder && <Button className="min-h-12" onClick={() => onOrder(o.id)}>{t("ch_open_order")}</Button>}{o && onPay && (o.status === "open" || o.status === "billing") && <Button className="min-h-12" onClick={() => onPay(o.id)}>{t("ch_open_bill")}</Button>}{i.thread && onChat && <Button className="min-h-12" onClick={onChat}>{t("hd_chat")}</Button>}</div>
      {i.status === "open" && i.thread && <section className="space-y-2"><label className="block space-y-1.5"><span className="text-sm font-medium">{t("hd_draft")}</span><textarea rows={4} maxLength={500} value={words} onChange={(e) => setText(e.target.value)} lang={i.lang} className={cx(INPUT, "py-2.5")} /></label><Button variant="primary" className="min-h-12 w-full" busy={busy} disabled={!words.trim()} onClick={() => void reply()}>{t("hd_send")}</Button></section>}
      {open && <Button variant={i.status === "working" || !i.thread ? "primary" : "secondary"} className="min-h-12 w-full" onClick={() => setAsk("solve")}>{t("hd_solve")}</Button>}
      {i.status === "solved" && <p className="text-signal">{t("hd_asked")}</p>}
      {i.solvedAt && <p className="text-sm text-signal">{t("hd_solved_by", i.solver ?? "–", fmtTime(i.solvedAt), Math.max(1, Math.round((i.solvedAt - i.at) / 60_000)))}{i.fix && ` · ${t(`hd_f_${i.fix}`)}`}{i.note && `: ${i.note}`}</p>}
      {ask === "solve" && <SolveBox asks={!!i.thread} onClose={() => setAsk(null)} onSave={(b) => { setAsk(null); void post(`/issues/${i.id}/solve`, b); }} />}
      {ask === "give" && <Modal title={t("hd_give")} onClose={() => setAsk(null)}><div className="space-y-2">{crew.map((s) => <Button key={s.id} className="min-h-14 w-full justify-between" disabled={s.id === i.owner?.id} onClick={() => { setAsk(null); void post(`/issues/${i.id}/owner`, { staffId: s.id }); }}><span>{s.name}</span><span className="text-signal">{t(`role_${s.role}`)}</span></Button>)}</div></Modal>}
    </div>
  );
}
function SolveBox({ asks, onSave, onClose }: { asks: boolean; onSave: (b: { fix: Issue["fix"]; note?: string }) => void; onClose: () => void }) {
  const t = useT(), [fix, setFix] = useState<Issue["fix"]>(), [note, setNote] = useState(""), ok = fix && (fix !== "other" || note.trim());
  return (
    <Modal title={t("hd_what_done")} onClose={onClose}>
      <div className="space-y-4"><div role="group" aria-label={t("hd_what_done")} className="flex flex-wrap gap-2">{FIXES.map((f) => <Chip key={f} on={fix === f} onClick={() => setFix(f)}>{t(`hd_f_${f}`)}</Chip>)}</div>
        <label className="block space-y-1.5"><span className="text-sm font-medium">{t("hd_note")}</span><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} className={INPUT} /></label>
        <p className="text-sm text-signal">{t(fix === "discount" ? "hd_discount_help" : asks ? "hd_will_ask" : "hd_no_ask")}</p>
        <Button variant="primary" className="min-h-14 w-full" disabled={!ok} onClick={() => onSave({ fix, note: note.trim() || undefined })}>{t("hd_solve")}</Button></div>
    </Modal>
  );
}
/** Choosing the kind and, when there is one, the dish: the same for the guest and for a waiter who is told. */
export function ProblemForm({ items, action, busy, err, onSend }: { items: string[]; action: string; busy: boolean; err?: string; onSend: (b: { kind: Issue["kind"]; item?: string; text?: string }) => void }) {
  const t = useT(), [kind, setKind] = useState<Issue["kind"]>(), [item, setItem] = useState<string>(), [text, setText] = useState(""), dish = kind && kind !== "bill" && items.length > 0;
  return (
    <div className="space-y-4">
      <div role="group" aria-label={t("hd_ask")} className="grid grid-cols-2 gap-2">{ISSUE_KINDS.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cx("min-h-14 rounded-xl border px-3 text-left font-medium", kind === k ? "border-teal bg-teal/20" : "border-line")}>{t(`hd_k_${k}`)}</button>)}</div>
      {dish && <div><p className="mb-1.5 text-sm font-medium">{t("hd_dish")}</p><div className="flex flex-wrap gap-2">{items.map((x) => <Chip key={x} on={item === x} onClick={() => setItem(item === x ? undefined : x)}>{x}</Chip>)}</div></div>}
      <label className="block space-y-1.5"><span className="text-sm font-medium">{t("hd_more")}</span><input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} className={INPUT} /></label>
      {err && <p role="alert" className="font-medium text-crit">{err}</p>}
      <Button variant="primary" className="min-h-14 w-full text-base" busy={busy} disabled={!kind || (kind === "other" && !text.trim())} onClick={() => onSend({ kind: kind!, item: dish ? item : undefined, text: text.trim() || undefined })}>{action}</Button>
    </div>
  );
}
/** On an order: a guest said something is wrong, and the waiter writes it down. */
export function LogProblem({ o, small }: { o: Order; small?: boolean }) {
  const t = useT(), v = usePos(), say = useContext(Say), why = useIssueWhy(), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), id = useRef(uuid());
  if (!v.business?.connect || !o.number || o.status === "void") return null;
  return <>{small ? <IconButton icon="alert" label={t("hd_log")} onClick={() => setOpen(true)} /> : <Button className="min-h-12" onClick={() => setOpen(true)}>{t("hd_log")}</Button>}{open && <Modal title={t("hd_log_title")} onClose={() => setOpen(false)}><ProblemForm items={[...new Set(o.items.filter((i) => !i.voided && i.productId !== v.business!.id).map((i) => i.name))]} action={t("hd_log_save")} busy={busy} onSend={async (b) => { setBusy(true); const r = await engine().talk("POST", "/issues", { id: id.current, orderId: o.id, ...b }); setBusy(false); if (r.code) why(r.code); else { id.current = uuid(); setOpen(false); say(t("hd_logged")); } }} /></Modal>}</>;
}
