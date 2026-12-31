"use client";
// Connect in the till: guests' and staff's messages. Everything here needs the internet; orders and payments do not.
import { useCallback, useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { fmtTime, uuid } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { hasText } from "@/lib/pos/text";
import type { ChatThread, ChatView, DeskView, GuestMessage, Issue, Order } from "@/lib/types";
import { useNewTicketAlert } from "../kitchen-sound";
import { Button, cx, Modal } from "../ui";
import { IssueCard, IssueRow } from "./desk";
import { Ask, AskText, engine, Icon, INPUT, Note, Say, usePos, useT } from "./kit";
import { share } from "./pay";

type Open = { thread: ChatThread; messages: GuestMessage[] };
const useWhy = () => { const t = useT(), say = useContext(Say); return (code: string) => say(t(code === "network" ? "err_offline" : [`ch_err_${code}`, `err_cmd_${code}`].find(hasText) ?? "err_cmd_generic"), true); };
function useName() { const t = useT(); return (x: ChatThread) => x.kind === "staff" ? t(`ch_room_${x.id}`) : x.table ? t("table_title", x.table) : x.name || (x.orderNumber ? t("order_short", x.orderNumber) : t("ch_guest")); }
export function useMessageText() {
  const t = useT();
  return (m: GuestMessage) => m.kind === "text" ? m.text : m.kind === "order" ? `${t("ch_m_order")}: ${m.text}` : m.kind === "help" ? (([k, ...x]) => `${t("ch_m_help")}: ${t(`hd_k_${k}`)}${x[0] ? `. ${x.join(" ")}` : ""}`)(m.text.split("\n")) : m.kind === "declined" ? `${t("ch_m_declined")}${m.text ? `: ${m.text}` : ""}` : t(`ch_m_${m.kind}`, m.text);
}

/** The bell: how many messages wait, and the way in. Guests' messages are heard as well. */
export function Messages({ onOrder, onPay }: { onOrder?: (id: string) => void; onPay?: (id: string) => void }) {
  const t = useT(), v = usePos(), on = !!v.business?.connect && v.conn === "live", [view, setView] = useState<ChatView | null>(null), [desk, setDesk] = useState<DeskView | null>(null), [round, setRound] = useState(0), seller = v.me!.role !== "kitchen", [open, setOpen] = useState(false), [at, setAt] = useState<string | null>(null);
  useEffect(() => { if (!on) return; let off = false; void engine().talk<ChatView>("GET", "/chat").then((r) => { if (r.data && !off) setView(r.data); }); if (seller) void engine().talk<DeskView>("GET", "/issues").then((r) => { if (r.data && !off) setDesk(r.data); }); return () => { off = true; }; }, [on, v.chat, seller, round]);
  const l = on ? view : null, issues = on ? desk : null, urgent = issues?.open.filter((i) => i.status === "open") ?? [], n = (l?.unread ?? 0) + urgent.filter((i) => !l?.threads.some((x) => x.id === i.thread && x.unread)).length;
  const go = { order: onOrder && ((id: string) => { setOpen(false); setAt(null); onOrder(id); }), pay: onPay && ((id: string) => { setOpen(false); setAt(null); onPay(id); }) }, shown = at?.startsWith("i:") ? [...(issues?.open ?? []), ...(issues?.done ?? [])].find((i) => i.id === at.slice(2)) : undefined;
  useNewTicketAlert(!!l, (l?.threads ?? []).filter((x) => x.unread && x.kind !== "staff" && x.last).map((x) => x.last!.id).concat(urgent.map((i) => `${i.id}${i.reopened}`)));
  if (!v.business?.connect) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={n ? t("ch_open_n", n) : t("ch_open")} className="relative grid size-12 shrink-0 place-items-center rounded-xl text-signal hover:bg-raised hover:text-mist"><Icon d="chat" />{n > 0 && <span className="tnum absolute top-1 right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-warn px-1 text-xs font-bold text-abyss">{n > 99 ? "99+" : n}</span>}</button>
      {open && (
        <Modal title={t("ch_title")} onClose={() => { setOpen(false); setAt(null); }}>
          {!on ? <Note>{t("ch_offline")}</Note> : at?.startsWith("i:") ? <div className="space-y-2"><Button variant="ghost" className="min-h-12" onClick={() => setAt(null)}>‹ {t("ch_all")}</Button>{shown ? <IssueCard key={`${shown.id}:${shown.reopened}`} i={shown} onChange={() => setRound((x) => x + 1)} onChat={() => setAt(shown.thread!)} onOrder={go.order} onPay={go.pay} /> : <Note>{t("hd_gone")}</Note>}</div>
            : at ? <Talk key={at} id={at} issue={issues?.open.find((i) => i.thread === at)} onIssue={(i) => setAt(`i:${i.id}`)} onBack={() => setAt(null)} go={go} /> : !l ? <Note>…</Note> : <List view={l} desk={issues} onPick={setAt} />}
        </Modal>
      )}
    </>
  );
}

function List({ view, desk, onPick }: { view: ChatView; desk: DeskView | null; onPick: (id: string) => void }) {
  const t = useT(), name = useName(), said = useMessageText(), guests = view.threads.filter((x) => x.kind !== "staff"), staff = view.threads.filter((x) => x.kind === "staff"), seller = usePos().me!.role !== "kitchen";
  const row = (x: ChatThread) => (
    <li key={x.id}><button type="button" onClick={() => onPick(x.id)} className="flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border border-line bg-raised px-4 py-2 text-left">
      <span className="min-w-0"><span className="flex flex-wrap items-center gap-x-2 font-semibold">{name(x)}{x.table && x.orderNumber ? <span className="text-sm font-normal text-signal">{t("order_short", x.orderNumber)}</span> : null}{x.draft && <span className="text-sm text-warn">{t("ch_draft_new")}</span>}</span>
        <span className={cx("block truncate text-sm", x.unread ? "text-mist" : "text-signal")}>{x.last ? said(x.last) : t("ch_none")}</span></span>
      <span className="shrink-0 text-right text-xs text-signal">{x.last && fmtTime(x.last.at)}{x.unread > 0 && <span className="tnum mt-1 ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-warn px-1 font-bold text-abyss">{x.unread}</span>}</span></button></li>
  );
  return (
    <div className="space-y-5">
      {!!desk?.open.length && <section><h3 className="mb-2 font-semibold">{t("hd_title")}</h3><ul className="space-y-2">{desk.open.map((i) => <IssueRow key={i.id} i={i} onClick={() => onPick(`i:${i.id}`)} />)}</ul></section>}
      {seller && <section><h3 className="mb-2 font-semibold">{t("ch_guests")}</h3>{guests.length ? <ul className="space-y-2">{guests.map(row)}</ul> : <p className="text-sm text-signal">{t("ch_no_guests")}</p>}</section>}
      <section><h3 className="mb-2 font-semibold">{t("ch_staff")}</h3><ul className="space-y-2">{staff.map(row)}</ul></section>
    </div>
  );
}

/** A conversation as bubbles; `me` is the side that is reading. */
export function Bubbles({ list, me }: { list: GuestMessage[]; me: "guest" | "staff" | string }) {
  const t = useT(), said = useMessageText(), end = useRef<HTMLLIElement>(null), last = list.at(-1)?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [last]);
  return (
    <ul className="space-y-2">{list.map((m) => {
      const mine = m.from === me || (m.from === "staff" && m.name === me);
      return <li key={m.id} className={cx("flex", mine ? "justify-end" : "justify-start")}><div className={cx("max-w-[85%] rounded-2xl px-3.5 py-2", mine ? "bg-teal/25" : "bg-raised", m.kind !== "text" && "border border-line")}>
        {!mine && m.name && <p className="text-xs text-signal">{m.name}</p>}<p className="break-words whitespace-pre-wrap">{said(m)}</p><p className="text-right text-xs text-signal">{fmtTime(m.at)}{mine && m.seen && ` · ${t("ch_seen")}`}</p></div></li>;
    })}<li ref={end} aria-hidden /></ul>
  );
}

function Talk({ id, issue, onIssue, onBack, go }: { id: string; issue?: Issue; onIssue: (i: Issue) => void; onBack: () => void; go: { order?: (id: string) => void; pay?: (id: string) => void } }) {
  const t = useT(), v = usePos(), say = useContext(Say), why = useWhy(), name = useName(), [talk, setTalk] = useState<Open | null>(null), [text, setText] = useState(""), [busy, setBusy] = useState(false), [ask, setAsk] = useState<"accept" | "decline" | "close" | "show" | null>(null);
  const mid = useRef(uuid());   // the same message keeps its id until it was sent
  const take = useCallback((r: { data: Open | null; code: string }) => { if (r.data) setTalk(r.data); return !!r.data; }, []);
  useEffect(() => { let off = false; void engine().talk<Open>("GET", `/chat/${id}?read=1`).then((r) => { if (!off) take(r); }); return () => { off = true; }; }, [id, v.chat, take]);
  if (!talk) return <Note>…</Note>;
  const x = talk.thread, d = x.draft, guest = x.kind !== "staff", bills = v.orders.filter((o) => (o.status === "open" || o.status === "billing") && o.number > 0 && (x.kind === "table" ? o.tableId === x.tableId : o.id === x.orderId));
  const post = async (path: string, body: unknown) => { setBusy(true); const r = await engine().talk<Open>("POST", `/chat/${id}/${path}`, body), ok = take(r); setBusy(false); if (!ok) why(r.code); return ok; };
  const send = async (s: string) => { if (s.trim() && !busy && await post("messages", { id: mid.current, text: s.trim() })) { mid.current = uuid(); setText(""); } };
  const accept = async (orderId?: string) => { setAsk(null); setBusy(true); const r = await engine().accept(id, d!.id, orderId); setBusy(false); if (r.data) say(t("ch_accepted")); else why(r.code); take(await engine().talk<Open>("GET", `/chat/${id}?read=1`)); };
  const quick = x.kind === "table" ? ["ch_q_coming", "ch_q_minute"] : ["ch_q_yes", "ch_q_arrive"];
  const line = (o: Order) => <><span>{t("order_short", o.number)}</span><span className="tnum">{formatTzs(o.total)}</span></>;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><Button variant="ghost" className="min-h-12" onClick={onBack}>‹ {t("ch_all")}</Button><p className="min-w-0 flex-1 truncate text-right font-semibold">{name(x)}</p></div>
      {issue && <ul><IssueRow i={issue} onClick={() => onIssue(issue)} /></ul>}
      {guest && <div className="flex flex-wrap gap-2">
        {x.orderId && go.order && <Button className="min-h-12" onClick={() => go.order!(x.orderId!)}>{t("ch_open_order")}</Button>}
        {x.orderId && go.pay && (x.orderStatus === "open" || x.orderStatus === "billing") && <Button className="min-h-12" onClick={() => go.pay!(x.orderId!)}>{t("ch_open_bill")}</Button>}
        {x.kind === "table" && !x.orderId && x.open && bills.length > 0 && <Button className="min-h-12" onClick={() => setAsk("show")}>{t("ch_show")}</Button>}
        {x.phone && <a href={`tel:${x.phone.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-12 items-center px-2 font-medium text-teal-hi underline underline-offset-4">{x.phone}</a>}
      </div>}
      <div className="max-h-[42dvh] min-h-32 overflow-y-auto overscroll-contain">{talk.messages.length ? <Bubbles list={talk.messages} me={guest ? "staff" : v.me!.name} /> : <Note>{t("ch_none")}</Note>}</div>
      {d && <section className="rounded-xl border border-warn bg-warn/10 p-3"><h3 className="font-semibold text-warn">{t("ch_draft")}</h3>
        <ul className="my-2">{d.items.map((i) => <li key={i.id} className="flex justify-between gap-3"><span>{i.qty}× {i.name}{i.note && <span className="block text-sm text-warn">{i.note}</span>}</span><span className="tnum">{formatTzs(i.qty * i.unitPrice)}</span></li>)}</ul>
        <p className="mb-2 flex justify-between font-semibold"><span>{t("total")}</span><span className="tnum">{formatTzs(d.items.reduce((n, i) => n + i.qty * i.unitPrice, 0))}</span></p>
        <div className="grid grid-cols-2 gap-2"><Button className="min-h-12" disabled={busy} onClick={() => setAsk("decline")}>{t("ch_decline")}</Button><Button variant="primary" className="min-h-12" busy={busy} onClick={() => (bills.length ? setAsk("accept") : void accept())}>{t("ch_accept")}</Button></div></section>}
      {x.open ? <>
        {guest && <div className="flex flex-wrap gap-2">{quick.map((q) => <button key={q} type="button" disabled={busy} onClick={() => void send(t(q))} className="min-h-11 rounded-full border border-line px-4 text-sm">{t(q)}</button>)}</div>}
        <form className="flex gap-2" onSubmit={(e: FormEvent) => { e.preventDefault(); void send(text); }}><input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={t("ch_write")} aria-label={t("ch_write")} className={INPUT} /><Button type="submit" variant="primary" className="min-h-12" disabled={!text.trim()} busy={busy}>{t("ch_send")}</Button></form>
        {guest && <Button variant="ghost" className="min-h-11 text-signal" onClick={() => setAsk("close")}>{t("ch_close")}</Button>}
      </> : <p className="text-sm text-signal">{t("ch_closed")}</p>}
      {(ask === "accept" || ask === "show") && <Modal title={t(ask === "accept" ? "ch_which" : "ch_show_which")} onClose={() => setAsk(null)}><div className="space-y-2">
        {bills.map((o) => <Button key={o.id} className="min-h-14 w-full justify-between" onClick={() => { if (ask === "accept") void accept(o.id); else { setAsk(null); void post("order", { orderId: o.id }); } }}>{line(o)}</Button>)}
        {ask === "accept" ? x.kind !== "order" && <Button variant="primary" className="min-h-14 w-full" onClick={() => void accept()}>{t("ch_new")}</Button> : <p className="text-sm text-signal">{t("ch_show_help")}</p>}</div></Modal>}
      {ask === "decline" && <AskText title={t("ch_decline")} label={t("ch_decline_why")} action={t("ch_decline")} max={300} onSave={(s) => void post("decline", { draftId: d!.id, text: s })} onClose={() => setAsk(null)} />}
      {ask === "close" && <Ask title={t("ch_close")} text={t("ch_close_help")} action={t("ch_close")} onYes={() => void post("close", {})} onClose={() => setAsk(null)} />}
    </div>
  );
}

/** A private link to one order, to send to the guest in any app. */
export function GuestLink({ o }: { o: Order }) {
  const t = useT(), v = usePos(), say = useContext(Say), why = useWhy(), [busy, setBusy] = useState(false);
  if (!v.business?.connect || o.type === "counter" || !o.number || o.status === "void") return null;
  return <Button className="min-h-12" busy={busy} onClick={async () => { setBusy(true); const r = await engine().talk<{ path: string }>("POST", `/orders/${o.id}/guest-link`, {}); setBusy(false); if (r.data) await share(`${t("ch_link_text", v.business!.name, o.number)} ${location.origin}${r.data.path}`, v.business!.name, () => say(t("copied"))); else why(r.code); }}>{t("ch_link")}</Button>;
}
