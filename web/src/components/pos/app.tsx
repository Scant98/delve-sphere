"use client";
// The web till (/pos): the Android app's three jobs in a browser, for iPhones, iPads and computers. Installs to the home screen and works offline.
import Image from "next/image";
import { useCallback, useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { fmtTime } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { isManager, type Op } from "@/lib/pos/ops";
import { DEFAULT_WHATSAPP, waLink } from "@/lib/store";
import type { AttendanceMe } from "@/lib/attendance";
import type { Module } from "@/lib/types";
import { ThemePicker } from "../theme";
import { Button, cx, Loading, Modal, Notice } from "../ui";
import { Counter } from "./counter";
import { Messages } from "./chat";
import { Kitchen } from "./kitchen";
import { Dishes } from "../dish";
import { Ask, BIG, CLAIM, engine, followLink, forgetScreens, IconButton, INPUT, keep, kept, Say, screensOf, setLang, useKept, useLang, usePos, useT, windowId } from "./kit";
import { Waiter } from "./waiter";

/** One window at a time holds the till, so the queue is never sent twice. */
function useTill() {
  const claim = useRef<(steal: boolean) => void>(() => {});
  useEffect(() => {
    document.documentElement.setAttribute("data-pos", "");   // started: hides the note in app/pos/page.tsx
    const note = document.getElementById("pos-stuck"); if (note) note.style.display = "none";
    const e = engine();
    let release = () => {}, dead = false;
    const ask = (steal: boolean, again: boolean) => {
      if (dead) return;
      // Plain http on a local network, or an old browser: the newest window writes its name, and the others hear it and stop.
      if (!navigator.locks) { try { localStorage.setItem(CLAIM, windowId); } catch { /* saving a sale will say so */ } return e.start(); }
      navigator.locks.request("delve-pos", steal ? { steal: true } : { ifAvailable: true }, (lock) => {
        if (!lock) { if (!dead && again) setTimeout(() => ask(false, false), 400); else if (!dead) e.stop("elsewhere"); return; }   // a reload lets go a moment late
        if (dead) return;
        e.start();
        return new Promise<void>((r) => { release = r; });
      }).catch(() => e.stop("elsewhere"));   // another window took it
    };
    claim.current = (steal) => ask(steal, false);
    ask(false, true);
    const other = (x: StorageEvent) => { if (!navigator.locks && x.key === CLAIM && x.newValue !== windowId) e.stop("elsewhere"); };
    window.addEventListener("storage", other);
    const seen = () => (document.visibilityState === "visible" ? e.wake() : e.hide()), wake = () => e.wake(), hide = () => e.hide();
    const beat = setInterval(() => { if (document.visibilityState === "visible") e.tick(); }, 30_000);
    document.addEventListener("visibilitychange", seen); window.addEventListener("online", wake); window.addEventListener("pagehide", hide);
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/pos-sw.js", { scope: "/pos" }).catch(() => { /* still works online */ });
    void navigator.storage?.persist?.();
    return () => { dead = true; clearInterval(beat); window.removeEventListener("storage", other); document.removeEventListener("visibilitychange", seen); window.removeEventListener("online", wake); window.removeEventListener("pagehide", hide); e.stop("loading"); release(); };
  }, []);
  return useCallback(() => claim.current(true), []);
}

export function PosApp() {
  const take = useTill(), [round, setRound] = useState(0), v = usePos(), t = useT(), lang = useLang(), [said, setSaid] = useState<{ text: string; bad?: boolean; n: number } | null>(null);
  const say = useCallback((text: string, bad?: boolean) => setSaid((s) => ({ text, bad, n: (s?.n ?? 0) + 1 })), []);
  useEffect(() => { if (!said) return; const id = setTimeout(() => setSaid(null), said.bad ? 6000 : 3000); return () => clearTimeout(id); }, [said]);
  return (
    <Say.Provider value={say}><Dishes.Provider value={v.products}>
      <div lang={lang} className="pos-app flex h-dvh flex-col bg-abyss pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-mist select-none">
        {v.phase === "loading" ? <div className="grid flex-1 place-items-center"><Loading label={t("loading_business")} /></div>
          : v.phase === "signin" ? <SignIn />
          : v.phase === "elsewhere" ? <Stop title={t("elsewhere")} text={t("elsewhere_body")}><Button variant="primary" className={BIG} onClick={take}>{t("use_here")}</Button></Stop>
          : <Main key={`${v.me!.id}:${round}`} onOpen={(link) => { history.replaceState(null, "", location.pathname + link); setRound((n) => n + 1); }} />}
        {said && <div key={said.n} role={said.bad ? "alert" : "status"} popover="manual" ref={(e) => e?.showPopover?.()} className={cx("fixed inset-x-4 top-auto bottom-24 m-auto w-fit max-w-md rounded-xl border px-4 py-3 text-center font-medium shadow-xl", said.bad ? "border-crit bg-surface text-crit" : "border-teal bg-surface text-mist")}>{said.text}</div>}
      </div>
    </Dishes.Provider></Say.Provider>
  );
}

const Stop = ({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) => (
  <main className="mx-auto grid max-w-sm flex-1 content-center justify-items-center gap-4 p-6 text-center"><Image unoptimized src="/delve-mark.png" alt="DELVE" width={72} height={54} /><h1 className="text-xl font-semibold">{title}</h1><p className="text-signal">{text}</p>{children}</main>
);

function SignIn() {
  const t = useT(), v = usePos(), lang = useLang(), [code, setCode] = useState(() => { try { return localStorage.getItem("delve_code") ?? ""; } catch { return ""; } });
  const [user, setUser] = useState(() => kept("delve_pos_user", "")), [pin, setPin] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!code.trim() || !user.trim() || !/^\d{4,8}$/.test(pin)) return setErr("err_fields_required");
    setBusy(true); setErr(null);
    const r = await engine().login(code.trim().toUpperCase(), user.trim(), pin);
    setBusy(false); setPin("");
    if (r === "ok" || r === "unsent") { try { localStorage.setItem("delve_code", code.trim().toUpperCase()); } catch { /* typed again next time */ } keep("delve_pos_user", user.trim()); }
    else setErr({ invalid: "err_invalid_credentials", limited: "err_rate_limited", paused: "access_paused", offline: "err_offline", server: "err_server" }[r]);
  }
  const field = (label: string, input: React.ReactNode) => <label className="block space-y-1.5"><span className="text-sm font-medium">{label}</span>{input}</label>;
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <form onSubmit={submit} noValidate className="mx-auto max-w-sm space-y-4 p-6">
        <div className="flex justify-end gap-2">{(["en", "sw"] as const).map((l) => <button key={l} type="button" aria-pressed={l === lang} onClick={() => setLang(l)} className={cx("min-h-11 rounded-lg px-3 text-sm font-medium", l === lang ? "text-teal-hi underline underline-offset-4" : "text-signal")}>{l === "en" ? "English" : "Kiswahili"}</button>)}</div>
        <Image unoptimized src="/delve-wordmark.png" alt="DELVE" width={887} height={539} priority className="brand-wordmark mx-auto h-24 w-auto" />
        <h1 className="text-center text-xl font-semibold">{t("login_title")}</h1>
        {v.expired && !err && <Notice>{t("session_expired")}</Notice>}
        {err && <Notice tone="crit">{t(err)}</Notice>}
        {field(t("field_business_code"), <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="organization" autoCorrect="off" spellCheck={false} className={INPUT} />)}
        {field(t("field_username"), <input value={user} onChange={(e) => setUser(e.target.value)} autoCapitalize="none" autoComplete="username" autoCorrect="off" spellCheck={false} className={INPUT} />)}
        {field(t("field_pin"), <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))} autoComplete="current-password" className={INPUT} />)}
        <Button type="submit" variant="primary" busy={busy} className={BIG}>{t(busy ? "signing_in" : "action_sign_in")}</Button>
        <p className="text-center text-sm text-signal">{t("need_code")}</p>
      </form>
      {v.unsent && (
        <Modal title={t("unsynced_title")} onClose={() => void engine().settle(false)} sticky>
          <p className="mb-5 text-signal"><strong className="text-mist">{v.unsent.name}.</strong> {t("unsynced_body", v.unsent.count)}</p>
          <div className="grid gap-2"><Button className="min-h-12" onClick={() => void engine().settle(false)}>{t("action_cancel")}</Button><Button variant="danger" className="min-h-12" onClick={() => void engine().settle(true)}>{t("action_discard_and_sign_in")}</Button></div>
        </Modal>
      )}
    </main>
  );
}

const JOB = { waiter: "waiter", cashier: "counter", kitchen: "kitchen" } as const;

function Main({ onOpen }: { onOpen: (link: string) => void }) {
  const v = usePos(), role = v.me!.role, b = v.business!, say = useContext(Say), [clear] = useState(() => followLink(role, b.modules));   // before the kept screens are read
  const t = useT(), [picked, setPicked] = useKept<Module | null>("module", null), [menu, setMenu] = useState(false), [bad, setBad] = useState(false);
  useEffect(() => { if (location.search) history.replaceState(null, "", location.pathname); }, []);   // a reload must not follow the link again
  useEffect(() => { if (!clear) say(t("link_unsent"), true); }, [clear, say, t]);
  const mine: Module[] = isManager(role) ? b.modules : role in JOB ? b.modules.filter((m) => m === JOB[role as keyof typeof JOB]) : [];
  const now = mine.length === 1 ? mine[0] : mine.find((m) => m === picked);
  const [tone, text] = v.conn === "offline" && v.local === "live" ? ["bg-warn", v.pending ? t("conn_local_pending", v.pending) : t("conn_local")] : v.conn === "offline" ? ["bg-warn", v.pending ? t("conn_offline_pending", v.pending) : t("conn_offline")] : v.conn === "connecting" ? ["bg-signal", t("conn_connecting")] : ["bg-teal-hi", v.pending ? t("conn_syncing", v.pending) : t("conn_live")];
  if (v.paused) return (
    <Stop title="DELVE" text={t("access_paused")}>
      <a href={waLink(DEFAULT_WHATSAPP, "Hello, our DELVE service is paused. How can we turn it on again?")} target="_blank" rel="noopener" className="inline-flex min-h-12 items-center rounded-xl bg-teal px-5 font-semibold text-on-accent">WhatsApp DELVE</a>
      <Button className="min-h-12" onClick={() => setMenu(true)}>{t("menu")}</Button>{menu && <Menu onClose={() => setMenu(false)} />}
    </Stop>
  );
  return (
    <>
      <header className="flex min-h-14 items-center gap-1 border-b border-line bg-surface px-1">
        {mine.length > 1 && now ? <IconButton icon="back" label={t("action_back")} onClick={() => setPicked(null)} /> : <Image unoptimized src="/delve-mark.png" alt="" width={499} height={373} className="mx-2 h-7 w-auto" />}
        <div className="min-w-0 flex-1"><p className="truncate leading-tight font-semibold">{b.name}</p><p className="truncate text-xs text-signal">{t("signed_in_as", v.me!.name, t(`role_${role}`))}</p></div>
        <span role="status" className="flex max-w-[42%] items-center gap-1.5 text-right text-xs leading-tight font-medium text-signal"><span className={cx("size-2.5 shrink-0 rounded-full", tone)} />{text}</span>
        <Messages onOrder={b.modules.includes("waiter") && (isManager(role) || role === "waiter") ? (id) => onOpen(`?order=${id}`) : undefined} onPay={b.modules.includes("counter") && (isManager(role) || role === "cashier") ? (id) => onOpen(`?pay=${id}`) : undefined} />
        <IconButton icon="menu" label={t("menu")} onClick={() => setMenu(true)} />
      </header>
      {v.failed.length > 0 && (
        <div role="alert" className="flex items-center gap-2 border-b border-crit bg-crit/15 pl-4 text-sm"><p className="min-w-0 flex-1 py-2"><strong>{t("failed_banner", v.failed.length)}</strong><span className="block text-signal"><Reason {...v.failed[0]} /></span></p><Button variant="ghost" className="min-h-12 text-crit" onClick={() => setBad(true)}>{t("failed_open")}</Button></div>
      )}
      <main className="flex min-h-0 flex-1 flex-col">
        {now === "waiter" ? <Waiter /> : now === "counter" ? <Counter /> : now === "kitchen" ? <Kitchen /> : mine.length ? (
          <div className="mx-auto w-full max-w-xl space-y-3 overflow-y-auto p-4"><h1 className="text-2xl font-semibold">{t("modules_title")}</h1>
            {mine.map((m) => <button key={m} type="button" onClick={() => setPicked(m)} className="block min-h-22 w-full rounded-2xl border border-line bg-surface p-5 text-left hover:border-teal"><span className="block text-xl font-semibold">{t(`module_${m}`)}</span><span className="text-signal">{t(`module_${m}_desc`)}</span></button>)}</div>
        ) : <Stop title={b.name} text={t("no_modules")}><a href="/home" className="inline-flex min-h-12 items-center font-medium text-teal-hi underline underline-offset-4">{t("back_office")}</a></Stop>}
      </main>
      {menu && <Menu onClose={() => setMenu(false)} />}
      {bad && v.failed.length > 0 && <FailedList onClose={() => setBad(false)} />}
    </>
  );
}
/** What the server refused, with the money in it, so nobody throws away a payment without seeing it. */
function FailedList({ onClose }: { onClose: () => void }) {
  const t = useT(), v = usePos(), [sure, setSure] = useState<string | null>(null), orders = [...new Set(v.failed.map((x) => x.op.orderId))];
  const what = (op: Op) => {
    const o = v.orders.find((x) => x.id === op.orderId), of = o?.number ? ` ${t("order_short", o.number)}` : "";
    const more = op.t === "pay" ? `${t(`method_${op.method}`)} ${formatTzs(op.amount)}${op.reference ? ` (${op.reference})` : ""}` : op.t === "discount" ? formatTzs(op.amount) : "items" in op ? op.items.map((i) => `${i.qty}× ${i.name}`).join(", ") : "";
    return `${t(`op_${op.t}`)}${of}${more ? `: ${more}` : ""}`;
  };
  return (
    <Modal title={t("failed_title")} onClose={onClose}>
      <p className="mb-3 text-signal">{t("failed_help")}</p>
      {orders.map((id) => <section key={id} className="mb-5"><ul className="mb-2 divide-y divide-line border-y border-line">{v.failed.filter((x) => x.op.orderId === id).map((x, i) => <li key={i} className="py-2.5"><p className="font-medium">{what(x.op)}</p><p className="text-sm text-signal"><Reason {...x} /></p></li>)}</ul>
      <div className="grid grid-cols-2 gap-2"><Button variant="danger" className="min-h-12" onClick={() => setSure(id)}>{t("action_discard")}</Button><Button variant="primary" className="min-h-12" onClick={() => engine().retry(id)}>{t("action_try_again")}</Button></div></section>)}
      {sure && <Ask title={t("action_discard")} text={t("failed_help")} action={t("action_discard")} onYes={() => engine().discard(sure)} onClose={() => setSure(null)} />}
    </Modal>
  );
}
function Reason({ code, message }: { code: string; message: string }) { const t = useT(), k = `err_cmd_${code}`, s = t(k); return <>{s === k ? message : s}</>; }

function Menu({ onClose }: { onClose: () => void }) {
  const t = useT(), v = usePos(), lang = useLang(), [out, setOut] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(false);
  const leave = async () => { const mine = screensOf(); setBusy(true); setErr(false); if (await engine().logout()) { if (!v.pending) forgetScreens(mine); } else { setBusy(false); setErr(true); } };
  const link = "flex min-h-12 items-center font-medium text-teal-hi underline underline-offset-4";
  return (
    <Modal title={t("menu")} onClose={onClose}>
      <div className="space-y-5">
        {!v.paused && <Clock />}
        <section><h3 className="mb-2 font-semibold">{t("language")}</h3><div className="grid grid-cols-2 gap-2">{(["en", "sw"] as const).map((l) => <Button key={l} className={cx("min-h-12", l === lang && "border-teal text-teal-hi")} aria-pressed={l === lang} onClick={() => setLang(l)}>{l === "en" ? "English" : "Kiswahili"}</Button>)}</div></section>
        <section><h3 className="mb-2 font-semibold">{t("theme_title")}</h3><ThemePicker compact /></section>
        <nav className="border-t border-line pt-2">
          <a href="/get-app" className={link}>{t("install")}</a><a href="/my-work" className={link}>{t("my_work")}</a>{(isManager(v.me!.role) || v.me!.role === "accountant") && <a href="/home" className={link}>{t("back_office")}</a>}
        </nav>
        {err && <Notice tone="crit">{t("err_offline")}</Notice>}
        <Button className="min-h-12 w-full" busy={busy} onClick={() => (v.pending ? setOut(true) : void leave())}>{t("action_logout")}</Button>
      </div>
      {out && <Ask title={t("logout_confirm_title")} text={t("logout_confirm_pending", v.pending)} action={t("action_logout")} onYes={() => void leave()} onClose={() => setOut(false)} />}
    </Modal>
  );
}

function Clock() {
  const t = useT(), [me, setMe] = useState<AttendanceMe | null>(null), [busy, setBusy] = useState(true), [msg, setMsg] = useState("");
  const ask = useCallback(async (action?: "in" | "out") => {
    let r = await engine().attendance(action);
    const bad = r.status === 0 ? "clock_err_offline" : r.status >= 400 ? ({ not_linked: "clock_err_not_linked", already_in: "clock_err_already_in", not_in: "clock_err_not_in" }[r.code] ?? "clock_err_generic") : "";
    if (action) r = await engine().attendance();
    if (r.status === 200) setMe(r.data as AttendanceMe);
    setMsg(bad); setBusy(false);
  }, []);
  useEffect(() => { const id = setTimeout(() => void ask(), 0); return () => clearTimeout(id); }, [ask]);
  return (
    <section>
      <h3 className="font-semibold">{t("clock_title")}</h3>
      <p role="status" className="mb-2 text-sm text-signal">{msg ? t(msg) : !me ? "…" : !me.linked ? t("clock_err_not_linked") : me.open ? t("clock_in_since", fmtTime(me.open.inAt)) : t("clock_out_now")}</p>
      {me?.linked ? <Button variant="primary" busy={busy} className="min-h-12 w-full" onClick={() => { setBusy(true); void ask(me.open ? "out" : "in"); }}>{t(me.open ? "action_clock_out" : "action_clock_in")}</Button>
        : !me && msg && <Button className="min-h-12 w-full" busy={busy} onClick={() => { setBusy(true); void ask(); }}>{t("action_try_again")}</Button>}
    </section>
  );
}

