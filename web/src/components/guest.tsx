"use client";
// What a guest sees after scanning the code on a table, or opening a link. No sign-in: the visit's own key is kept on this phone.
import "./white.css";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { fmtTime, uuid } from "@/lib/client";
import { dishPhotoSmall } from "@/lib/dish-photos";
import { formatTzs } from "@/lib/money";
import { hasText } from "@/lib/pos/text";
import type { GuestView } from "@/lib/types";
import { Bubbles } from "./pos/chat";
import { ProblemForm } from "./pos/desk";
import { INPUT, setLang, useLang, useT } from "./pos/kit";
import { Button, cx, Loading, Modal } from "./ui";

const LINK = "delve_guest_link", KEY = "delve_guest", EVERY = 5000;
const get = (k: string) => { try { return sessionStorage.getItem(k) ?? localStorage.getItem(k); } catch { return null; } }, put = (k: string, v: string | null) => { for (const s of [() => sessionStorage, () => localStorage]) try { if (v === null) s().removeItem(k); else s().setItem(k, v); } catch { /* this visit only */ } };
let link: string | null | undefined, key: string | null = null;
/** The code in the address is taken out at once. The same code opened again on the same phone carries on with the same visit. */
function start(): string | null {
  if (link !== undefined) return link;
  const h = decodeURIComponent(location.hash.slice(1)), fresh = /^[A-Za-z0-9]+\.[tos][\w-]*\.[\w-]+$/.test(h) ? h : null, old = get(LINK);
  if (fresh) { history.replaceState(null, "", location.pathname); if (fresh !== old) { put(KEY, null); put(LINK, fresh); } }
  link = fresh ?? old; key = get(KEY);
  return link;
}
interface Answer { status: number; code: string; data: unknown }
const call = async (method: string, path = "", body?: unknown): Promise<Answer> => {
  try {
    const r = await fetch(`/api/v1/guest${path}`, { method, cache: "no-store", signal: AbortSignal.timeout(15_000), headers: { ...(key ? { "x-delve-guest": key } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }), data = await r.json().catch(() => null);
    return { status: r.status, code: data?.error ?? "", data };
  } catch { return { status: 0, code: "network", data: null }; }
};
/** Opens the visit when there is none, or when the old one has ended and the code was scanned again. */
async function enter(again: boolean): Promise<Answer> {
  if (!key || again) { const r = await call("POST", "/open", { link }); if (r.status !== 201) return r; key = (r.data as { token: string }).token; put(KEY, key); }
  return call("GET");
}
const nothing = () => () => {};
export function GuestPage() {
  const has = useSyncExternalStore(nothing, () => !!start(), () => null);
  return <div className="white min-h-dvh">{has === null ? <Loading /> : has ? <Visit /> : <Stopped text="gs_no_link" />}</div>;
}
const Stopped = ({ text, children }: { text: string; children?: React.ReactNode }) => { const t = useT(); return <main className="mx-auto grid min-h-dvh max-w-sm content-center justify-items-center gap-4 p-6 text-center"><Image unoptimized src="/delve-mark.png" alt="DELVE" width={72} height={54} /><p className="text-lg">{t(text)}</p>{children}</main>; };

type Cart = Record<string, number>;
function Visit() {
  const t = useT(), lang = useLang(), [v, setV] = useState<GuestView | null>(null), [down, setDown] = useState(false), [ended, setEnded] = useState<string | null>(null), [tab, setTab] = useState<"order" | "menu" | "chat">("menu"), [cart, setCart] = useState<Cart>({}), [send, setSend] = useState(false), [help, setHelp] = useState(false), [err, setErr] = useState(""), [seen, setSeen] = useState(0);
  const first = useRef(true);
  const take = useCallback((r: Answer) => {
    if (r.status === 200) { const x = r.data as GuestView; setV(x); setDown(false); if (first.current) { first.current = false; if (x.order) setTab("order"); } return true; }
    if (r.status === 401) setEnded("gs_ended"); else if (r.code === "suspended") setEnded("gs_paused"); else if (!r.status || r.status >= 500) setDown(true); else setErr(r.code);
    return false;
  }, []);
  useEffect(() => {
    let off = false, busy = false;
    const look = async () => { if (busy || (document.hidden && !first.current)) return; busy = true; const r = first.current ? await enter(false).then((x) => (x.status === 401 && key ? enter(true) : x)) : await call("GET"); busy = false; if (!off) take(r); };
    void look(); const id = setInterval(look, EVERY); document.addEventListener("visibilitychange", look); addEventListener("online", look);
    return () => { off = true; clearInterval(id); document.removeEventListener("visibilitychange", look); removeEventListener("online", look); };
  }, [take]);
  const staff = v?.messages.filter((m) => m.from === "staff").length ?? 0, news = tab === "chat" ? 0 : Math.max(0, staff - seen);
  if (ended) return <Stopped text={ended} />;
  if (!v) return down ? <Stopped text="gs_offline" /> : err ? <Stopped text={hasText(`gs_err_${err}`) ? `gs_err_${err}` : "err_cmd_generic"} /> : <Loading />;
  const why = (c: string) => t(hasText(`gs_err_${c}`) ? `gs_err_${c}` : c === "network" ? "gs_offline" : "err_cmd_generic"), o = v.order, canOrder = v.kind !== "order" && !v.draft && (!o || o.status === "open" || o.status === "billing");
  const n = Object.values(cart).reduce((a, b) => a + b, 0), total = v.menu.products.reduce((a, p) => a + (cart[p.id] ?? 0) * p.price, 0);
  const go = (x: typeof tab) => { setSeen(staff); setTab(x); setErr(""); };
  return (
    <main className={cx("mx-auto max-w-xl p-4", n > 0 && tab === "menu" ? "pb-32" : "pb-10")}>
      <header className="mb-4 flex items-start justify-between gap-3"><div><h1 className="text-2xl font-semibold">{v.business.name}</h1><p className="text-signal">{v.table ? t("table_title", v.table) : v.kind === "shop" ? t("gs_ahead") : t("takeaway")}</p></div>
        <div className="flex">{(["en", "sw"] as const).map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)} className={cx("min-h-11 px-2 text-sm font-medium", l === lang ? "text-teal-hi underline underline-offset-4" : "text-signal")}>{l === "en" ? "English" : "Kiswahili"}</button>)}</div></header>
      {down && <p role="alert" className="mb-3 rounded-xl border border-warn bg-warn/10 px-4 py-3 font-medium text-warn">{t("gs_offline")}</p>}
      <Help v={v} onAsk={() => setHelp(true)} take={take} why={why} />
      <div role="tablist" className="mb-4 grid grid-cols-3 border-b border-line">{(["menu", "order", "chat"] as const).map((x) => <button key={x} type="button" role="tab" aria-selected={tab === x} onClick={() => go(x)} className={cx("relative min-h-13 border-b-2 font-semibold", tab === x ? "border-teal-hi text-teal-hi" : "border-transparent text-signal")}>{t(`gs_tab_${x}`)}{x === "chat" && news > 0 && <span className="tnum ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-warn px-1 text-xs font-bold text-white">{news}</span>}</button>)}</div>
      {tab === "menu" ? <Menu v={v} cart={cart} set={(id, q) => setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(20, q)) }))} can={canOrder} /> : tab === "order" ? <MyOrder v={v} take={take} why={why} onMenu={() => go("menu")} /> : <Chat v={v} take={take} why={why} />}
      {tab === "menu" && n > 0 && canOrder && <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"><Button variant="primary" className="mx-auto flex min-h-14 w-full max-w-xl justify-between text-base" onClick={() => setSend(true)}><span>{t("gs_review", n)}</span><span className="tnum">{formatTzs(total)}</span></Button></div>}
      {help && <HelpBox v={v} lang={lang} why={why} onClose={() => setHelp(false)} onSent={(r) => { setHelp(false); take(r); }} />}
      {send && <Send v={v} cart={cart} total={total} why={why} onClose={() => setSend(false)} onSent={(r) => { setSend(false); setCart({}); take(r); go("order"); }} />}
    </main>
  );
}

/** Always at hand: ask for help, see who is on it, and say whether it is right now. */
function Help({ v, onAsk, take, why }: { v: GuestView; onAsk: () => void; take: (r: Answer) => boolean; why: (c: string) => string }) {
  const t = useT(), i = v.issue, [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const say = async (ok: boolean) => { setBusy(true); setErr(""); const r = await call("POST", "/help/verdict", { issueId: i!.id, ok }); setBusy(false); if (!take(r)) setErr(why(r.code)); };
  if (!i) return <Button className="mb-4 min-h-12 w-full" onClick={onAsk}>{t("hd_need")}</Button>;
  return (
    <section role="status" className={cx("mb-4 rounded-2xl border p-4", i.status === "solved" ? "border-teal bg-teal/10" : "border-warn bg-warn/10")}>
      <p className="font-semibold">{i.status === "solved" ? t("hd_right_now") : i.owner ? t("hd_helping", i.owner) : t("hd_told")}</p><p className="text-sm text-signal">{t(`hd_k_${i.kind}`)}</p>
      {i.status === "solved" && <div className="mt-3 grid grid-cols-2 gap-2"><Button className="min-h-12" disabled={busy} onClick={() => void say(false)}>{t("hd_not_yet")}</Button><Button variant="primary" className="min-h-12" busy={busy} onClick={() => void say(true)}>{t("hd_yes")}</Button></div>}
      {err && <p role="alert" className="mt-2 font-medium text-crit">{err}</p>}
    </section>
  );
}
function HelpBox({ v, lang, why, onClose, onSent }: { v: GuestView; lang: string; why: (c: string) => string; onClose: () => void; onSent: (r: Answer) => void }) {
  const t = useT(), [busy, setBusy] = useState(false), [err, setErr] = useState(""), id = useRef(uuid());
  return <Modal title={t("hd_ask")} onClose={onClose}><ProblemForm items={[...new Set((v.order?.items ?? []).map((i) => i.name))]} action={t("hd_send_help")} busy={busy} err={err} onSend={async (b) => { setBusy(true); setErr(""); const r = await call("POST", "/help", { id: id.current, lang, ...b }); setBusy(false); if (r.status === 200) onSent(r); else setErr(why(r.code)); }} /></Modal>;
}

function Menu({ v, cart, set, can }: { v: GuestView; cart: Cart; set: (id: string, q: number) => void; can: boolean }) {
  const t = useT();
  return (
    <div className="space-y-6">
      {v.draft && <p role="status" className="rounded-xl border border-warn bg-warn/10 px-4 py-3">{t("gs_waiting")}</p>}
      {v.menu.categories.map((c) => { const l = v.menu.products.filter((p) => p.categoryId === c.id); return l.length > 0 && (
        <section key={c.id}><h2 className="mb-2 text-lg font-semibold">{c.name}</h2><ul className="divide-y divide-line border-y border-line">{l.map((p) => {
          const src = p.picture ? `/api/v1/guest/picture/${v.business.code}/${p.id}?v=${p.picture}` : dishPhotoSmall(p.name), q = cart[p.id] ?? 0;
          return <li key={p.id} className={cx("flex min-h-18 items-center gap-3 py-2", !p.available && "opacity-60")}><span className="size-14 shrink-0">{src && <Image src={src} alt="" width={192} height={192} unoptimized className={cx("size-full", p.picture ? "rounded-xl object-cover" : "object-contain")} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />}</span>
            <span className="min-w-0 flex-1"><span className="block font-medium">{p.name}</span><span className="tnum text-signal">{p.available ? formatTzs(p.price) : t("gs_sold_out")}</span></span>
            {can && p.available && <span className="flex items-center">{q > 0 && <><button type="button" onClick={() => set(p.id, q - 1)} aria-label={`${t("gs_less")} ${p.name}`} className="grid size-12 place-items-center rounded-xl border border-line text-xl">−</button><span className="tnum w-9 text-center text-lg font-semibold" aria-live="polite">{q}</span></>}<button type="button" onClick={() => set(p.id, q + 1)} aria-label={`${t("gs_more")} ${p.name}`} className="grid size-12 place-items-center rounded-xl border border-teal text-xl text-teal-hi">+</button></span>}</li>;
        })}</ul></section>); })}
    </div>
  );
}

function Send({ v, cart, total, why, onClose, onSent }: { v: GuestView; cart: Cart; total: number; why: (c: string) => string; onClose: () => void; onSent: (r: Answer) => void }) {
  const t = useT(), l = v.menu.products.filter((p) => cart[p.id]), [name, setName] = useState(v.name ?? ""), [phone, setPhone] = useState(v.phone ?? ""), [note, setNote] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [err, setErr] = useState(""), id = useRef(uuid()), shop = v.kind === "shop";
  async function go(e: FormEvent) {
    e.preventDefault();
    if (shop && (!name.trim() || phone.replace(/\D/g, "").length < 9)) return setErr(t("gs_who"));
    setBusy(true); setErr("");
    const r = await call("POST", "/order", { id: id.current, name: name.trim() || undefined, phone: phone.trim() || undefined, items: l.map((p) => ({ productId: p.id, qty: cart[p.id], unitPrice: p.price, note: note[p.id]?.trim() || undefined })) });
    setBusy(false); if (r.status === 200) onSent(r); else setErr(why(r.code));
  }
  return (
    <Modal title={t("gs_review_title")} onClose={onClose}>
      <form className="space-y-4" onSubmit={go}>
        <ul className="space-y-3">{l.map((p) => <li key={p.id}><p className="flex justify-between gap-3 font-medium"><span>{cart[p.id]}× {p.name}</span><span className="tnum">{formatTzs(cart[p.id] * p.price)}</span></p><input value={note[p.id] ?? ""} onChange={(e) => setNote({ ...note, [p.id]: e.target.value })} maxLength={100} placeholder={t("gs_note")} aria-label={`${t("gs_note")}: ${p.name}`} className={cx(INPUT, "mt-1")} /></li>)}</ul>
        <p className="flex justify-between text-lg font-semibold"><span>{t("total")}</span><span className="tnum">{formatTzs(total)}</span></p>
        {shop && <div className="grid gap-3"><label className="block space-y-1.5"><span className="text-sm font-medium">{t("gs_name")}</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name" className={INPUT} /></label><label className="block space-y-1.5"><span className="text-sm font-medium">{t("gs_phone")}</span><input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} type="tel" autoComplete="tel" className={INPUT} /></label></div>}
        <p className="text-sm text-signal">{t("gs_send_help")}</p>
        {err && <p role="alert" className="font-medium text-crit">{err}</p>}
        <Button type="submit" variant="primary" className="min-h-14 w-full text-base" busy={busy}>{t("gs_send_order")}</Button>
      </form>
    </Modal>
  );
}

function MyOrder({ v, take, why, onMenu }: { v: GuestView; take: (r: Answer) => boolean; why: (c: string) => string; onMenu: () => void }) {
  const t = useT(), o = v.order, [busy, setBusy] = useState(false), [err, setErr] = useState(""), id = useRef(uuid()), asked = v.messages.some((m) => m.kind === "bill" && v.now - m.at < 5 * 60_000), open = o && (o.status === "open" || o.status === "billing");
  const bill = async () => { setBusy(true); setErr(""); const r = await call("POST", "/bill", { id: id.current }); setBusy(false); if (take(r)) id.current = uuid(); else setErr(why(r.code)); };
  return (
    <div className="space-y-4">
      {v.draft && <section className="rounded-2xl border border-warn bg-warn/10 p-4"><h2 className="font-semibold text-warn">{t("gs_waiting")}</h2><ul className="mt-2">{v.draft.items.map((i) => <li key={i.id}>{i.qty}× {i.name}</li>)}</ul></section>}
      {o ? <section className="rounded-2xl border border-line p-4">
        <div className="flex items-baseline justify-between gap-3"><h2 className="text-lg font-semibold">{t("order_short", o.number)}</h2><p className="font-medium text-teal-hi">{t(o.status === "paid" ? "gs_paid" : `gs_step_${o.step}`)}</p></div>
        {o.promise && <p className="mt-2 text-signal">{t("gs_ready_at")} <strong className="tnum block text-2xl text-mist">{fmtTime(o.promise.from)}–{fmtTime(o.promise.to)}</strong></p>}
        <ul className="my-3 divide-y divide-line border-y border-line">{o.items.map((i, k) => <li key={k} className="flex justify-between gap-3 py-2"><span>{i.qty}× {i.name}</span><span className="tnum">{formatTzs(i.qty * i.unitPrice)}</span></li>)}</ul>
        {o.discount > 0 && <p className="flex justify-between text-signal"><span>{t("discount_title")}</span><span className="tnum">−{formatTzs(o.discount)}</span></p>}
        <p className="flex justify-between text-lg font-semibold"><span>{t("total")}</span><span className="tnum">{formatTzs(o.total)}</span></p>
        {o.paid > 0 && open && <p className="flex justify-between text-warn"><span>{t("pay_balance_due")}</span><span className="tnum">{formatTzs(o.total - o.paid)}</span></p>}
      </section> : !v.draft && <section className="grid justify-items-center gap-4 rounded-2xl border border-line p-6 text-center"><p className="text-signal">{t(v.kind === "table" ? "gs_no_order_table" : "gs_no_order")}</p><Button variant="primary" className="min-h-12" onClick={onMenu}>{t("gs_see_menu")}</Button></section>}
      {(v.kind === "table" ? !o || open : open) && <Button className="min-h-14 w-full text-base" busy={busy} disabled={asked} onClick={bill}>{t(asked ? "gs_bill_asked" : "gs_bill")}</Button>}
      {err && <p role="alert" className="font-medium text-crit">{err}</p>}
    </div>
  );
}

function Chat({ v, take, why }: { v: GuestView; take: (r: Answer) => boolean; why: (c: string) => string }) {
  const t = useT(), [text, setText] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), id = useRef(uuid());
  // The words stay in the box until they arrived.
  const go = async (e: FormEvent) => { e.preventDefault(); if (!text.trim()) return; setBusy(true); setErr(""); const r = await call("POST", "/messages", { id: id.current, text: text.trim() }); setBusy(false); if (take(r)) { id.current = uuid(); setText(""); } else setErr(why(r.code)); };
  return (
    <div className="space-y-4">
      {v.messages.length ? <Bubbles list={v.messages} me="guest" /> : <p className="py-8 text-center text-signal">{t("gs_chat_empty")}</p>}
      <form onSubmit={go} className="flex gap-2"><input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={t("gs_ask")} aria-label={t("gs_ask")} className={INPUT} /><Button type="submit" variant="primary" className="min-h-12" busy={busy} disabled={!text.trim()}>{t("ch_send")}</Button></form>
      {err && <p role="alert" className="font-medium text-crit">{err}</p>}
    </div>
  );
}
