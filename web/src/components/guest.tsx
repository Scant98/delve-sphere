"use client";
// What a guest sees after scanning the code on a table, or opening a link. No sign-in: the visit's own key is kept on this phone.
import "./white.css";
import "./guest.css";
import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { fmtTime, uuid } from "@/lib/client";
import { dishPhoto, dishPhotoSmall, dishScene } from "@/lib/dish-photos";
import { formatTzs } from "@/lib/money";
import { hasText } from "@/lib/pos/text";
import type { GuestView } from "@/lib/types";
import { Bubbles } from "./pos/chat";
import { ProblemForm } from "./pos/desk";
import { setLang, useLang, useT } from "./pos/kit";
import { cx } from "./ui";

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
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
type Dish = GuestView["menu"]["products"][number];
type Cart = Record<string, number>;
type Page = { k: "dish"; id: string } | { k: "all" | "cart" | "order" | "chat" | "help" };

export function GuestPage() {
  const has = useSyncExternalStore(nothing, () => !!start(), () => null);
  return <div className="white gs">{has === null ? <Waiting /> : has ? <Visit /> : <Stopped text="gs_no_link" />}</div>;
}
const Waiting = () => <div className="gs-app grid place-items-center" role="status" aria-label="Loading"><span className="gs-dots"><i /><i /><i /></span></div>;
const Stopped = ({ text }: { text: string }) => { const t = useT(); return <main className="gs-app gs-hero grid content-end gap-4 p-7 pb-14 text-white"><Image unoptimized src="/delve-mark.png" alt="DELVE" width={72} height={54} /><p className="text-2xl leading-snug">{t(text)}</p></main>; };
/** "Your|order": the first line plain, the second in the slanted serif. */
function Title({ k, children }: { k: string; children?: ReactNode }) { const t = useT(), [a, b] = t(k).split("|"); return <div className="gs-head"><h1>{a}<br /><em>{b}</em></h1>{children}</div>; }
const Svg = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const Back = ({ onClick }: { onClick: () => void }) => { const t = useT(); return <button type="button" className="gs-round" aria-label={t("gs_back")} onClick={onClick}><Svg d="M19 12H5m6-6-6 6 6 6" /></button>; };
/** The dish on its table, whole. A business's own photograph comes first; a dish with only a cut-out stands on the empty table; without either, its name does. */
function Pic({ p, code, name }: { p: Dish; code: string; name?: boolean }) {
  const [bad, setBad] = useState(false), own = p.picture && !bad, scene = own ? undefined : dishScene(p.name), cut = own || scene ? undefined : dishPhoto(p.name);
  return <>{own ? <Image src={`/api/v1/guest/picture/${code}/${p.id}?v=${p.picture}&size=large`} alt="" fill unoptimized draggable={false} className="object-cover" onError={() => setBad(true)} /> : <Image src={scene ?? "/guest/table.webp"} alt="" fill unoptimized draggable={false} className="object-cover" />}{cut && <Image src={cut} alt="" width={480} height={480} unoptimized draggable={false} className="gs-cut" />}{!own && !scene && !cut && name && <span aria-hidden="true" className="gs-word">{p.name}</span>}</>;
}
const Small = ({ p, code }: { p: Dish; code: string }) => { const src = p.picture ? `/api/v1/guest/picture/${code}/${p.id}?v=${p.picture}` : dishPhotoSmall(p.name); return <span className="gs-small">{src ? <Image src={src} alt="" width={192} height={192} unoptimized className={cx("size-full", p.picture ? "object-cover" : "object-contain p-1")} onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} /> : <span aria-hidden="true">{p.name[0]}</span>}</span>; };
/** A price that runs to its new value. */
function Price({ value }: { value: number }) {
  const [now, setNow] = useState(value), from = useRef(value);
  useEffect(() => { const a = from.current, t0 = performance.now(); let id = 0; from.current = value; const step = (t: number) => { const p = calm() ? 1 : Math.min(1, (t - t0) / 520); setNow(Math.round((a + (value - a) * (1 - (1 - p) ** 3)) / 50) * 50); if (p < 1) id = requestAnimationFrame(step); else setNow(value); }; id = requestAnimationFrame(step); return () => cancelAnimationFrame(id); }, [value]);
  return <><span aria-hidden="true" className="tnum">{formatTzs(now)}</span><span className="sr-only">{formatTzs(value)}</span></>;
}
/** One choice of a few. The dark pill slides to it. */
function Seg({ value, set, options, label }: { value: number; set: (n: number) => void; options: [number, string][]; label: string }) {
  const at = options.findIndex(([v]) => v === value);
  return <div role="group" aria-label={label} className="gs-seg">{at >= 0 && <i aria-hidden="true" style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${at * 100}%)` }} />}{options.map(([v, l]) => <button key={v} type="button" aria-pressed={v === value} onClick={() => set(v)}>{l}</button>)}</div>;
}

function Visit() {
  const t = useT(), lang = useLang(), [v, setV] = useState<GuestView | null>(null), [down, setDown] = useState(false), [ended, setEnded] = useState<string | null>(null), [cart, setCart] = useState<Cart>({}), [note, setNote] = useState<Record<string, string>>({}), [pages, setPages] = useState<Page[]>([]), [leaving, setLeaving] = useState(false), [err, setErr] = useState(""), [seen, setSeen] = useState(0);
  const first = useRef(true), depth = useRef(0);
  const take = useCallback((r: Answer) => {
    if (r.status === 200) { setV(r.data as GuestView); setDown(false); first.current = false; return true; }
    if (r.status === 401) setEnded("gs_ended"); else if (r.code === "suspended") setEnded("gs_paused"); else if (!r.status || r.status >= 500) setDown(true); else setErr(r.code);
    return false;
  }, []);
  useEffect(() => {
    let off = false, busy = false;
    const look = async () => { if (busy || (document.hidden && !first.current)) return; busy = true; const r = first.current ? await enter(false).then((x) => (x.status === 401 && key ? enter(true) : x)) : await call("GET"); busy = false; if (!off) take(r); };
    void look(); const id = setInterval(look, EVERY); document.addEventListener("visibilitychange", look); addEventListener("online", look);
    return () => { off = true; clearInterval(id); document.removeEventListener("visibilitychange", look); removeEventListener("online", look); };
  }, [take]);
  // The phone's own Back goes one page back here, and leaves only from the first one.
  useEffect(() => {
    const pop = () => { const n = Number((history.state as { gs?: number } | null)?.gs ?? 0); if (n >= depth.current) return; depth.current = n; setLeaving(true); setTimeout(() => { setPages((l) => l.slice(0, n)); setLeaving(false); }, calm() ? 0 : 340); };
    addEventListener("popstate", pop); return () => removeEventListener("popstate", pop);
  }, []);
  const staff = v?.messages.filter((m) => m.from === "staff").length ?? 0;
  const open = (p: Page) => { if (p.k === "chat") setSeen(staff); depth.current++; history.pushState({ gs: depth.current }, ""); setPages((l) => [...l, p]); }, back = () => history.back();
  /** One page in place of the one on top: after sending, the order's page. */
  const swap = (p: Page) => setPages((l) => [...l.slice(0, -1), p]);
  if (ended) return <Stopped text={ended} />;
  if (!v) return down ? <Stopped text="gs_offline" /> : err ? <Stopped text={hasText(`gs_err_${err}`) ? `gs_err_${err}` : "err_cmd_generic"} /> : <Waiting />;
  const why = (c: string) => t(hasText(`gs_err_${c}`) ? `gs_err_${c}` : c === "network" ? "gs_offline" : "err_cmd_generic"), o = v.order, can = v.kind !== "order" && !v.draft && (!o || o.status === "open" || o.status === "billing");
  // A dish taken off the menu is no longer in the order.
  const all = v.menu.products, count = all.reduce((a, p) => a + (cart[p.id] ?? 0), 0), put = (id: string, q: number) => setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(20, q)) }));
  const top = pages.at(-1), news = top?.k === "chat" ? 0 : Math.max(0, staff - seen);
  const show = (p: Page) => {
    if (p.k === "dish") { const d = all.find((x) => x.id === p.id); return d ? <DishPage key={d.id} p={d} v={v} can={can} put={(q, n) => { put(d.id, (cart[d.id] ?? 0) + q); if (n) setNote((l) => ({ ...l, [d.id]: n })); }} back={back} /> : <Missing back={back} />; }
    if (p.k === "all") return <AllPage v={v} cart={cart} put={put} can={can} back={back} onDish={(id) => open({ k: "dish", id })} />;
    if (p.k === "cart") return <CartPage v={v} cart={cart} put={put} note={note} setNote={(id, n) => setNote((l) => ({ ...l, [id]: n }))} why={why} back={back} onSent={(r) => { take(r); setCart({}); setNote({}); swap({ k: "order" }); }} />;
    if (p.k === "order") return <OrderPage v={v} take={take} why={why} back={back} />;
    if (p.k === "chat") return <ChatPage v={v} take={take} why={why} back={back} />;
    return <HelpPage v={v} lang={lang} take={take} why={why} back={back} />;
  };
  return (
    <div className={cx("gs-app", pages.length > 0 && !leaving && "gs-deep")}>
      <div className="gs-page gs-first" inert={pages.length > 0}>
        <header className="gs-head"><h1>{v.business.name}<br /><em>{v.table ? t("gs_table_word", v.table) : v.kind === "shop" ? t("gs_ahead") : t("takeaway")}</em></h1><button type="button" className="gs-round text-sm font-semibold" lang={lang === "en" ? "sw" : "en"} aria-label={lang === "en" ? "Kiswahili" : "English"} onClick={() => setLang(lang === "en" ? "sw" : "en")}>{lang === "en" ? "SW" : "EN"}</button></header>
        {down && <p role="alert" className="gs-note mx-5">{t("gs_offline")}</p>}
        {(o || v.draft) && <button type="button" className="gs-now" onClick={() => open({ k: "order" })}><span className="gs-pulse" aria-hidden="true" /><span className="min-w-0 flex-1 text-left"><strong className="block font-medium">{v.draft ? t("gs_waiting") : t(o!.status === "paid" ? "gs_paid" : `gs_step_${o!.step}`)}</strong>{o?.promise && <span className="text-sm opacity-70">{t("gs_ready_at")} {fmtTime(o.promise.from)}–{fmtTime(o.promise.to)}</span>}</span><Svg d="m9 6 6 6-6 6" /></button>}
        <Shelf v={v} onDish={(id) => open({ k: "dish", id })} />
        <nav className="gs-nav" aria-label={t("gs_tab_menu")}>
          {count > 0 && can && <button type="button" className="dark" onClick={() => open({ k: "cart" })}>{t("gs_review_title")}<b className="tnum">{count}</b></button>}
          <button type="button" className={count > 0 && can ? undefined : "dark"} onClick={() => open({ k: "all" })}>{t("gs_tab_menu")}</button>
          <button type="button" onClick={() => open({ k: "order" })}>{t("gs_tab_order")}</button>
          <button type="button" onClick={() => open({ k: "chat" })}>{t("gs_tab_chat")}{news > 0 && <b className="tnum">{news}</b>}</button>
          <button type="button" onClick={() => open({ k: "help" })}>{t("hd_need")}{v.issue && <i aria-hidden="true" />}</button>
        </nav>
      </div>
      {pages.map((p, i) => <div key={`${i}${p.k}${p.k === "dish" ? p.id : ""}`} className={cx("gs-page", i === pages.length - 1 ? leaving ? "gs-out" : "gs-in" : "gs-under")} inert={i < pages.length - 1}>{show(p)}</div>)}
    </div>
  );
}
const Missing = ({ back }: { back: () => void }) => { const t = useT(); return <div className="p-6"><Back onClick={back} /><p className="mt-6">{t("gs_err_product_unavailable")}</p></div>; };

/** Cards to swipe: the one in the middle stands up, its neighbours lean away. */
function Shelf({ v, onDish }: { v: GuestView; onDish: (id: string) => void }) {
  const t = useT(), groups = useMemo(() => v.menu.categories.map((c) => ({ ...c, l: v.menu.products.filter((p) => p.categoryId === c.id) })).filter((c) => c.l.length), [v.menu]), [cat, setCat] = useState<string | null>(null), g = groups.find((x) => x.id === cat) ?? groups[0], row = useRef<HTMLDivElement>(null), [at, setAt] = useState(0), id = g?.id;
  useLayoutEffect(() => {
    const el = row.current; if (!el) return; let f = 0;
    const lean = () => { f = 0; const mid = el.scrollLeft + el.clientWidth / 2, flat = calm(); let best = 0, near = Infinity; [...el.children].forEach((c, i) => { const x = c as HTMLElement, d = (x.offsetLeft + x.offsetWidth / 2 - mid) / x.offsetWidth, k = Math.max(-1, Math.min(1, d)); if (Math.abs(d) < near) { near = Math.abs(d); best = i; } x.style.transform = flat ? "" : `perspective(900px) rotateY(${-k * 15}deg) scale(${1 - Math.abs(k) * 0.16})`; x.style.zIndex = String(10 - Math.round(Math.abs(d))); }); setAt(best); };
    const on = () => { f ||= requestAnimationFrame(lean); };
    el.scrollLeft = 0; lean(); el.addEventListener("scroll", on, { passive: true }); addEventListener("resize", on);
    return () => { cancelAnimationFrame(f); el.removeEventListener("scroll", on); removeEventListener("resize", on); };
  }, [id, g?.l.length]);
  if (!g) return <p className="gs-note mx-5">{t("gs_none")}</p>;
  const tap = (i: number, p: Dish) => { const el = row.current!, c = el.children[i] as HTMLElement; if (i !== at) el.scrollTo({ left: c.offsetLeft + c.offsetWidth / 2 - el.clientWidth / 2, behavior: calm() ? "auto" : "smooth" }); else onDish(p.id); };
  return (
    <>
      <div role="group" aria-label={t("gs_tab_menu")} className="gs-cats">{groups.map((c) => <button key={c.id} type="button" aria-pressed={c.id === g.id} onClick={() => setCat(c.id)}>{c.name}<small>{t("gs_dishes", c.l.length)}</small></button>)}</div>
      <div ref={row} className="gs-row" key={g.id}>{g.l.map((p, i) => <button key={p.id} type="button" className={cx("gs-card", !p.available && "off")} onClick={() => tap(i, p)} onFocus={(e) => { if (e.currentTarget.matches(":focus-visible")) e.currentTarget.scrollIntoView({ inline: "center", block: "nearest" }); }}><Pic p={p} code={v.business.code} name /><span className="gs-shade" /><span className="gs-name">{p.name}</span><span className="gs-tag tnum">{p.available ? formatTzs(p.price) : t("gs_sold_out")}</span></button>)}</div>
      <p className="gs-at" aria-hidden="true">{g.l.length <= 12 && g.l.map((p, i) => <i key={p.id} className={i === at ? "on" : undefined} />)}</p>
    </>
  );
}

function DishPage({ p, v, can, put, back }: { p: Dish; v: GuestView; can: boolean; put: (q: number, note: string) => void; back: () => void }) {
  const t = useT(), [q, setQ] = useState(1), [note, setNote] = useState(""), [done, setDone] = useState(false), timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const add = () => { if (done) return; put(q, note.trim()); setDone(true); timer.current = window.setTimeout(back, calm() ? 500 : 950); };
  return (
    <div className="gs-hero gs-dish">
      <div className="flex justify-between"><Back onClick={back} /></div>
      <div className="gs-stage"><p className="gs-big tnum" aria-hidden="true">{(p.price / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k</p><div className="gs-photo"><Pic p={p} code={v.business.code} /></div></div>
      <div className="mt-auto pt-6"><h1 className="gs-dishname">{p.name}<br /><em>{v.menu.categories.find((c) => c.id === p.categoryId)?.name}</em></h1></div>
      <div className="gs-sheet">
        {!p.available ? <p className="py-3 text-center text-lg">{t("gs_soldout_page")}</p> : <>
          {can && <div className="gs-qty"><Seg label={t("gs_review_title")} value={q} set={setQ} options={[[1, "1"], [2, "2"], [3, "3"], [4, "4"]]} /></div>}
          <p className="mt-4 text-sm text-signal">{t("gs_for", q)}</p><p className="gs-price"><Price value={p.price * q} /></p>
          {can ? <><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} placeholder={t("gs_note")} aria-label={t("gs_note")} className="gs-input mt-4" /><button type="button" className={cx("gs-go mt-3", done && "ok")} onClick={add} aria-live="polite">{done ? <><Svg d="m5 12.5 4.5 4.5L19 7.5" />{t("gs_added")}</> : t("gs_add", q)}</button></> : <p className="mt-3 text-sm text-signal">{t(v.draft ? "gs_err_draft_waiting" : "gs_ask_ready")}</p>}
        </>}
      </div>
    </div>
  );
}

const Step = ({ p, q, put }: { p: Dish; q: number; put: (id: string, q: number) => void }) => { const t = useT(); return <span className="gs-step">{q > 0 && <><button type="button" onClick={() => put(p.id, q - 1)} aria-label={`${t("gs_less")} ${p.name}`}>−</button><span className="tnum" aria-live="polite">{q}</span></>}<button type="button" onClick={() => put(p.id, q + 1)} aria-label={`${t("gs_more")} ${p.name}`}>+</button></span>; };
function AllPage({ v, cart, put, can, back, onDish }: { v: GuestView; cart: Cart; put: (id: string, q: number) => void; can: boolean; back: () => void; onDish: (id: string) => void }) {
  const t = useT(), [q, setQ] = useState(""), want = q.trim().toLowerCase(), groups = v.menu.categories.map((c) => ({ ...c, l: v.menu.products.filter((p) => p.categoryId === c.id && p.name.toLowerCase().includes(want)) })).filter((c) => c.l.length);
  return (
    <div className="gs-plain"><Title k="gs_h_all"><Back onClick={back} /></Title>
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("gs_search")} aria-label={t("gs_search")} className="gs-input" />
      {groups.map((c) => <section key={c.id} className="mt-6"><h2 className="mb-2 px-1 font-medium">{c.name}</h2><ul className="gs-list">{c.l.map((p) => <li key={p.id} className={cx(!p.available && "opacity-55")}><button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => onDish(p.id)}><Small p={p} code={v.business.code} /><span className="min-w-0"><span className="block font-medium">{p.name}</span><span className="tnum text-sm text-signal">{p.available ? formatTzs(p.price) : t("gs_sold_out")}</span></span></button>{can && p.available && <Step p={p} q={cart[p.id] ?? 0} put={put} />}</li>)}</ul></section>)}
      {!groups.length && <p className="py-10 text-center text-signal">{t("gs_none")}</p>}
    </div>
  );
}

function CartPage({ v, cart, put, note, setNote, why, back, onSent }: { v: GuestView; cart: Cart; put: (id: string, q: number) => void; note: Record<string, string>; setNote: (id: string, n: string) => void; why: (c: string) => string; back: () => void; onSent: (r: Answer) => void }) {
  const t = useT(), l = v.menu.products.filter((p) => cart[p.id]), total = l.reduce((a, p) => a + cart[p.id] * p.price, 0), [name, setName] = useState(v.name ?? ""), [phone, setPhone] = useState(v.phone ?? ""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), id = useRef(uuid()), shop = v.kind === "shop", gone = l.some((p) => !p.available);
  async function go(e: FormEvent) {
    e.preventDefault();
    if (shop && (!name.trim() || phone.replace(/\D/g, "").length < 9)) return setErr(t("gs_who"));
    setBusy(true); setErr("");
    const r = await call("POST", "/order", { id: id.current, name: name.trim() || undefined, phone: phone.trim() || undefined, items: l.map((p) => ({ productId: p.id, qty: cart[p.id], unitPrice: p.price, note: note[p.id]?.trim() || undefined })) });
    setBusy(false); if (r.status === 200) onSent(r); else setErr(why(r.code));
  }
  return (
    <form className="gs-plain flex flex-col" onSubmit={go}><Title k="gs_h_order"><Back onClick={back} /></Title>
      {!l.length ? <p className="py-10 text-center text-signal">{t("gs_cart_empty")}</p> : <>
        <ul className="gs-list">{l.map((p) => <li key={p.id} className="flex-wrap"><Small p={p} code={v.business.code} /><span className="min-w-0 flex-1"><span className="block font-medium">{p.name}</span><span className="tnum text-sm text-signal">{p.available ? formatTzs(cart[p.id] * p.price) : t("gs_sold_out")}</span></span><Step p={p} q={cart[p.id]} put={put} /><input value={note[p.id] ?? ""} onChange={(e) => setNote(p.id, e.target.value)} maxLength={100} placeholder={t("gs_note")} aria-label={`${t("gs_note")}: ${p.name}`} className="gs-input basis-full" /></li>)}</ul>
        {shop && <div className="gs-list mt-4 grid gap-3 p-4"><label className="grid gap-1.5 text-sm">{t("gs_name")}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name" className="gs-input" /></label><label className="grid gap-1.5 text-sm">{t("gs_phone")}<input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} type="tel" autoComplete="tel" className="gs-input" /></label></div>}
        <div className="gs-foot"><p className="flex items-baseline justify-between px-1 text-lg"><span>{t("total")}</span><strong className="text-2xl font-medium tracking-tight"><Price value={total} /></strong></p>{err && <p role="alert" className="gs-note mt-2">{err}</p>}<button type="submit" className="gs-go mt-3" disabled={busy || gone}>{busy ? <span className="gs-dots"><i /><i /><i /></span> : t("gs_send_order")}</button><p className="mt-2 text-center text-sm text-signal">{t("gs_send_help")}</p></div>
      </>}
    </form>
  );
}

const STEPS = ["open", "cooking", "ready", "served"] as const;
function OrderPage({ v, take, why, back }: { v: GuestView; take: (r: Answer) => boolean; why: (c: string) => string; back: () => void }) {
  const t = useT(), o = v.order, [busy, setBusy] = useState(false), [err, setErr] = useState(""), id = useRef(uuid()), asked = v.messages.some((m) => m.kind === "bill" && v.now - m.at < 5 * 60_000), open = o && (o.status === "open" || o.status === "billing"), left = o?.promise ? Math.max(0, Math.ceil((o.promise.to - v.now) / 60_000)) : null;
  const bill = async () => { setBusy(true); setErr(""); const r = await call("POST", "/bill", { id: id.current }); setBusy(false); if (take(r)) id.current = uuid(); else setErr(why(r.code)); };
  return (
    <div className="gs-plain flex flex-col"><Title k={v.draft ? "gs_h_wait" : !o ? "gs_h_order" : o.status === "paid" ? "gs_h_paid" : `gs_h_way_${o.step}`}><Back onClick={back} /></Title>
      {left !== null && open && <div className="mb-4 px-1" role="status"><p className="gs-min tnum">0:{String(Math.min(59, left)).padStart(2, "0")}</p><p className="text-sm text-signal">{t("gs_ready_at")} {fmtTime(o!.promise!.from)}–{fmtTime(o!.promise!.to)}</p></div>}
      {v.draft && <section className="gs-list p-4"><p className="font-medium">{t("gs_waiting")}</p><ul className="mt-2 text-signal">{v.draft.items.map((i) => <li key={i.id} className="!block !p-0 !shadow-none">{i.qty}× {i.name}</li>)}</ul></section>}
      {o ? <section className={cx("gs-list p-4", v.draft && "mt-3")}>
        <p className="flex items-baseline justify-between gap-3"><strong className="font-medium">{t("order_short", o.number)}</strong><span className="text-sm text-signal">{t(o.status === "paid" ? "gs_paid" : `gs_step_${o.step}`)}</span></p>
        {open && <div className="gs-bar" role="img" aria-label={t("gs_steps")}>{STEPS.map((s, i) => <i key={s} className={cx(i < STEPS.indexOf(o.step) && "full", s === o.step && (s === "served" ? "full" : "on"))} />)}</div>}
        <ul className="mt-3">{o.items.map((i, k) => <li key={k} className="!px-0"><span className="flex-1">{i.qty}× {i.name}</span><span className="tnum">{formatTzs(i.qty * i.unitPrice)}</span></li>)}</ul>
        {o.discount > 0 && <p className="flex justify-between text-signal"><span>{t("discount_title")}</span><span className="tnum">−{formatTzs(o.discount)}</span></p>}
        <p className="mt-2 flex items-baseline justify-between text-lg"><span>{t("total")}</span><strong className="tnum text-2xl font-medium tracking-tight">{formatTzs(o.total)}</strong></p>
        {o.paid > 0 && open && <p className="flex justify-between text-warn"><span>{t("pay_balance_due")}</span><span className="tnum">{formatTzs(o.total - o.paid)}</span></p>}
      </section> : !v.draft && <section className="gs-list grid justify-items-center gap-4 p-6 text-center"><p className="text-signal">{t(v.kind === "table" ? "gs_no_order_table" : "gs_no_order")}</p><button type="button" className="gs-go" onClick={back}>{t("gs_see_menu")}</button></section>}
      {err && <p role="alert" className="gs-note mt-3">{err}</p>}
      {(o ? open : v.kind === "table" && !v.draft) && <div className="gs-foot"><button type="button" className={cx("gs-go", asked && "ok")} disabled={busy || asked} onClick={bill}>{asked && <Svg d="m5 12.5 4.5 4.5L19 7.5" />}{t(asked ? "gs_bill_asked" : "gs_bill")}</button></div>}
    </div>
  );
}

function ChatPage({ v, take, why, back }: { v: GuestView; take: (r: Answer) => boolean; why: (c: string) => string; back: () => void }) {
  const t = useT(), [text, setText] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), id = useRef(uuid());
  // The words stay in the box until they arrived.
  const go = async (e: FormEvent) => { e.preventDefault(); if (!text.trim()) return; setBusy(true); setErr(""); const r = await call("POST", "/messages", { id: id.current, text: text.trim() }); setBusy(false); if (take(r)) { id.current = uuid(); setText(""); } else setErr(why(r.code)); };
  return (
    <div className="gs-plain flex flex-col"><Title k="gs_h_chat"><Back onClick={back} /></Title>
      <div className="flex-1">{v.messages.length ? <Bubbles list={v.messages} me="guest" /> : <p className="py-10 text-center text-signal">{t("gs_chat_empty")}</p>}</div>
      <form onSubmit={go} className="gs-foot">{err && <p role="alert" className="gs-note mb-2">{err}</p>}<div className="gs-write"><input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={t("gs_ask")} aria-label={t("gs_ask")} /><button type="submit" aria-label={t("ch_send")} disabled={busy || !text.trim()}><Svg d="M12 19V5m-6 6 6-6 6 6" /></button></div></form>
    </div>
  );
}

/** Ask for help, see who is on it, and say whether it is right now. */
function HelpPage({ v, lang, take, why, back }: { v: GuestView; lang: string; take: (r: Answer) => boolean; why: (c: string) => string; back: () => void }) {
  const t = useT(), i = v.issue, [busy, setBusy] = useState(false), [err, setErr] = useState(""), id = useRef(uuid());
  const send = async (path: string, b: object) => { setBusy(true); setErr(""); const r = await call("POST", path, b); setBusy(false); if (take(r)) id.current = uuid(); else setErr(why(r.code)); };
  return (
    <div className="gs-plain"><Title k="gs_h_help"><Back onClick={back} /></Title>
      {i ? <section role="status" className="gs-list p-5"><p className="text-lg font-medium">{i.status === "solved" ? t("hd_right_now") : i.owner ? t("hd_helping", i.owner) : t("hd_told")}</p><p className="text-signal">{t(`hd_k_${i.kind}`)}</p>
        {i.status === "solved" && <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" className="gs-go pale" disabled={busy} onClick={() => void send("/help/verdict", { issueId: i.id, ok: false })}>{t("hd_not_yet")}</button><button type="button" className="gs-go" disabled={busy} onClick={() => void send("/help/verdict", { issueId: i.id, ok: true })}>{t("hd_yes")}</button></div>}{err && <p role="alert" className="gs-note mt-3">{err}</p>}</section>
        : <section className="gs-list gs-problem p-4"><ProblemForm items={[...new Set((v.order?.items ?? []).map((x) => x.name))]} action={t("hd_send_help")} busy={busy} err={err} onSend={(b) => void send("/help", { id: id.current, lang, ...b })} /></section>}
    </div>
  );
}
