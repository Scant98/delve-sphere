"use client";
// The web till (/pos): the Android app's three jobs in a browser, for iPhones, iPads and computers. Installs to the home screen and works offline.
import { useCallback, useEffect, useRef, useState } from "react";
import { fmtTime } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { isManager, type Op } from "@/lib/pos/ops";
import { DEFAULT_WHATSAPP, waLink } from "@/lib/store";
import type { AttendanceMe } from "@/lib/attendance";
import type { Module } from "@/lib/types";
import { Avatar, SignIn } from "../sign-in";
import { ThemePicker } from "../theme";
import { Button, cx, Loading, Modal, Notice } from "../ui";
import { Counter } from "./counter";
import { Kitchen } from "./kitchen";
import { Ask, BIG, Chip, CLAIM, engine, forgetScreens, Icon, IconButton, keep, kept, Say, screensOf, setLang, State, useKept, useLang, useMethodName, usePos, useT, windowId } from "./kit";
import { Waiter } from "./waiter";

/** On a phone every dialog of the till is a sheet at the bottom, near the thumb. */
const SHEET = "max-sm:[&_dialog]:mb-0 max-sm:[&_dialog]:w-full max-sm:[&_dialog]:max-w-none max-sm:[&_dialog]:rounded-b-none max-sm:[&_dialog]:pb-[env(safe-area-inset-bottom)]";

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
  const take = useTill(), v = usePos(), t = useT(), lang = useLang(), [said, setSaid] = useState<{ text: string; bad?: boolean; n: number } | null>(null);
  const say = useCallback((text: string, bad?: boolean) => setSaid((s) => ({ text, bad, n: (s?.n ?? 0) + 1 })), []);
  useEffect(() => { if (!said) return; const id = setTimeout(() => setSaid(null), said.bad ? 6000 : 3000); return () => clearTimeout(id); }, [said]);
  return (
    <Say.Provider value={say}>
      <div lang={lang} className={cx("pos-app flex h-dvh flex-col bg-abyss pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] text-mist select-none", SHEET)}>
        {v.phase === "loading" ? <div className="grid flex-1 place-items-center"><Loading label={t("loading_business")} /></div>
          : v.phase === "signin" ? <Welcome />
          : v.phase === "elsewhere" ? <Stop title={t("elsewhere")} text={t("elsewhere_body")}><Button variant="primary" className={BIG} onClick={take}>{t("use_here")}</Button></Stop>
          : <Main key={v.me!.id} />}
        {said && <div key={said.n} role={said.bad ? "alert" : "status"} popover="manual" ref={(e) => e?.showPopover?.()} className={cx("pointer-events-none fixed inset-x-4 top-[max(0.25rem,env(safe-area-inset-top))] bottom-auto m-auto w-fit max-w-md rounded-xl px-5 py-3.5 text-center font-medium shadow-xl", said.bad ? "bg-crit text-on-accent" : "accent-fill")}>{said.text}</div>}
      </div>
    </Say.Provider>
  );
}

const Stop = ({ title, text, children }: { title: string; text: string; children?: React.ReactNode }) => (
  <main className="mx-auto grid max-w-sm flex-1 content-center justify-items-center gap-4 p-6 text-center"><span role="img" aria-label="DELVE" className="brand-logo h-6" /><h1 className="text-2xl font-medium tracking-tight">{title}</h1><p className="text-signal">{text}</p>{children}</main>
);

function Welcome() {
  const t = useT(), v = usePos(), lang = useLang();
  async function signIn(code: string, user: string, pin: string, known: boolean) {
    const r = await engine().login(code, user, pin);
    if (r === "ok" || r === "unsent") { keep("delve_pos_user", user.toLowerCase()); return r === "ok" ? null : ""; }
    return t({ invalid: known ? "err_wrong_pin" : "err_invalid_credentials", limited: "err_rate_limited", paused: "access_paused", offline: "err_offline", server: "err_server" }[r]);
  }
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-8 px-6 py-5">
        <div className="flex items-center justify-between gap-4"><span role="img" aria-label="DELVE" className="brand-logo h-5" />
          <div className="flex">{(["en", "sw"] as const).map((l) => <button key={l} type="button" aria-pressed={l === lang} onClick={() => setLang(l)} className={cx("min-h-11 rounded-xl px-3 text-sm font-medium", l === lang ? "bg-tint text-teal-hi" : "text-signal")}>{l === "en" ? "English" : "Kiswahili"}</button>)}</div></div>
        <SignIn t={t} onSignIn={signIn} last={v.expired ? kept("delve_pos_user", "") : undefined}>{v.expired && <Notice>{t("session_expired")}</Notice>}</SignIn>
      </div>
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

function Main() {
  const t = useT(), v = usePos(), role = v.me!.role, b = v.business!, [picked, setPicked] = useKept<Module | null>("module", null), [menu, setMenu] = useState(false), [bad, setBad] = useState(false);
  const mine: Module[] = isManager(role) ? b.modules : role in JOB ? b.modules.filter((m) => m === JOB[role as keyof typeof JOB]) : [];
  const now = mine.length === 1 ? mine[0] : mine.find((m) => m === picked);
  const [tone, text] = v.conn === "offline" ? ["text-warn", v.pending ? t("conn_offline_pending", v.pending) : t("conn_offline")] : v.conn === "connecting" ? ["text-signal", t("conn_connecting")] : ["text-teal-hi", v.pending ? t("conn_syncing", v.pending) : t("conn_live")];
  if (v.paused) return (
    <Stop title="DELVE" text={t("access_paused")}>
      <a href={waLink(DEFAULT_WHATSAPP, "Hello, our DELVE service is paused. How can we turn it on again?")} target="_blank" rel="noopener" className="accent-fill inline-flex min-h-12 items-center rounded-xl px-5 font-semibold">WhatsApp DELVE</a>
      <Button className="min-h-12" onClick={() => setMenu(true)}>{t("menu")}</Button>{menu && <Menu onClose={() => setMenu(false)} />}
    </Stop>
  );
  const back = mine.length > 1 && !!now;
  return (
    <>
      <header className="flex min-h-14 items-center gap-2 border-b border-edge bg-surface px-2 shadow-card">
        {back && <IconButton icon="back" label={t("action_back")} onClick={() => setPicked(null)} className="-mr-2" />}
        <span role="img" aria-label="DELVE" className={cx("brand-logo ml-1 h-3 shrink-0 sm:mx-2 sm:h-3.5", (back || (v.conn === "offline" && v.pending > 0)) && "max-sm:hidden")} />
        <div className="min-w-0 flex-1"><p className="truncate leading-tight font-semibold">{b.name}</p><p className="truncate text-xs text-signal sm:hidden">{v.me!.name} · {t(`role_${role}`)}</p></div>
        <p role="status" className="max-w-[40%] text-xs leading-tight sm:text-sm"><State className={tone}>{text}</State></p>
        <button type="button" aria-label={`${t("menu")}: ${v.me!.name}`} onClick={() => setMenu(true)} className="flex min-h-12 shrink-0 items-center gap-2.5 rounded-xl px-1.5 hover:bg-raised">
          <Avatar name={v.me!.name} className="size-10" /><span className="text-left text-sm leading-tight max-sm:hidden"><span className="block font-semibold">{v.me!.name}</span><span className="text-signal">{t(`role_${role}`)}</span></span>
        </button>
      </header>
      {v.failed.length > 0 && (
        <div role="alert" className="flex items-center gap-3 bg-crit/10 px-4 py-2 text-sm"><p className="min-w-0 flex-1"><strong className="text-crit">{t("failed_banner", v.failed.length)}</strong><span className="block"><Reason {...v.failed[0]} /></span></p><Button variant="danger" className="min-h-12" onClick={() => setBad(true)}>{t("failed_open")}</Button></div>
      )}
      <main className="flex min-h-0 flex-1 flex-col">
        {now === "waiter" ? <Waiter /> : now === "counter" ? <Counter /> : now === "kitchen" ? <Kitchen /> : mine.length ? (
          <div className="mx-auto w-full max-w-xl space-y-3 overflow-y-auto p-4"><h1 className="mb-5 text-[1.75rem] leading-tight font-medium tracking-tight">{t("modules_title")}</h1>
            {mine.map((m) => <button key={m} type="button" onClick={() => setPicked(m)} className="card flex min-h-22 w-full items-center gap-4 p-5 text-left transition active:scale-[0.98] active:bg-tint"><span className="flex-1"><span className="block text-xl font-semibold">{t(`module_${m}`)}</span><span className="text-signal">{t(`module_${m}_desc`)}</span></span><Icon d="next" className="size-5 text-signal" /></button>)}</div>
        ) : <Stop title={b.name} text={t("no_modules")}><a href="/home" className="inline-flex min-h-12 items-center rounded-xl bg-raised px-5 font-medium">{t("back_office")}</a></Stop>}
      </main>
      {menu && <Menu onClose={() => setMenu(false)} />}
      {bad && v.failed.length > 0 && <FailedList onClose={() => setBad(false)} />}
    </>
  );
}
/** What the server refused, with the money in it, so nobody throws away a payment without seeing it. */
function FailedList({ onClose }: { onClose: () => void }) {
  const t = useT(), nameOf = useMethodName(), v = usePos(), [sure, setSure] = useState<string | null>(null), orders = [...new Set(v.failed.map((x) => x.op.orderId))];
  const what = (op: Op) => {
    const o = v.orders.find((x) => x.id === op.orderId), of = o?.number ? ` ${t("order_short", o.number)}` : "";
    const more = op.t === "pay" ? `${nameOf(op.method)} ${formatTzs(op.amount)}${op.reference ? ` (${op.reference})` : ""}` : op.t === "discount" ? formatTzs(op.amount) : "items" in op ? op.items.map((i) => `${i.qty}× ${i.name}`).join(", ") : "";
    return `${t(`op_${op.t}`)}${of}${more ? `: ${more}` : ""}`;
  };
  return (
    <Modal title={t("failed_title")} onClose={onClose}>
      <p className="mb-4 text-signal">{t("failed_help")}</p>
      {orders.map((id) => <section key={id} className="mb-5 rounded-2xl bg-crit/10 p-4"><ul className="mb-3 divide-y divide-line">{v.failed.filter((x) => x.op.orderId === id).map((x, i) => <li key={i} className="py-2.5 first:pt-0"><p className="font-semibold">{what(x.op)}</p><p className="text-sm text-signal"><Reason {...x} /></p></li>)}</ul>
      <div className="grid grid-cols-2 gap-2"><Button variant="danger" className="min-h-12" onClick={() => setSure(id)}>{t("action_discard")}</Button><Button variant="primary" className="min-h-12" onClick={() => engine().retry(id)}>{t("action_try_again")}</Button></div></section>)}
      {sure && <Ask title={t("action_discard")} text={t("failed_help")} action={t("action_discard")} onYes={() => engine().discard(sure)} onClose={() => setSure(null)} />}
    </Modal>
  );
}
function Reason({ code, message }: { code: string; message: string }) { const t = useT(), k = `err_cmd_${code}`, s = t(k); return <>{s === k ? message : s}</>; }

function Menu({ onClose }: { onClose: () => void }) {
  const t = useT(), v = usePos(), lang = useLang(), [out, setOut] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(false);
  const leave = async () => { const mine = screensOf(); setBusy(true); setErr(false); if (await engine().logout()) { if (!v.pending) forgetScreens(mine); } else { setBusy(false); setErr(true); } };
  const link = "flex min-h-13 items-center justify-between gap-3 font-medium", next = <Icon d="next" className="size-5 text-signal" />;
  return (
    <Modal title={t("menu")} onClose={onClose}>
      <div className="space-y-6">
        <section className="space-y-3">
          <p className="flex items-center gap-3"><Avatar name={v.me!.name} className="size-12 text-lg" /><span className="min-w-0"><span className="block text-lg leading-tight font-semibold break-words">{v.me!.name}</span><span className="text-signal">{t(`role_${v.me!.role}`)}</span></span></p>
          {err && <Notice tone="crit">{t("err_offline")}</Notice>}
          <Button variant="primary" className="min-h-12 w-full" busy={busy} onClick={() => (v.pending ? setOut(true) : void leave())}><Icon d="out" className="size-5" />{t("action_logout")}</Button>
        </section>
        {!v.paused && <Clock />}
        <nav className="divide-y divide-line border-y border-line">
          <a href="/my-work" className={link}>{t("my_work")}{next}</a>{(isManager(v.me!.role) || v.me!.role === "accountant") && <a href="/home" className={link}>{t("back_office")}{next}</a>}<a href="/get-app" className={link}>{t("install")}{next}</a>
        </nav>
        <section><h3 className="mb-2 font-medium">{t("language")}</h3><div className="grid grid-cols-2 gap-2">{(["en", "sw"] as const).map((l) => <Chip key={l} on={l === lang} onClick={() => setLang(l)}>{l === "en" ? "English" : "Kiswahili"}</Chip>)}</div></section>
        <section><h3 className="mb-2 font-medium">{t("theme_title")}</h3><ThemePicker compact /></section>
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
      <h3 className="font-medium">{t("clock_title")}</h3>
      <p role="status" className="mb-2 text-sm text-signal">{msg ? t(msg) : !me ? "…" : !me.linked ? t("clock_err_not_linked") : me.open ? t("clock_in_since", fmtTime(me.open.inAt)) : t("clock_out_now")}</p>
      {me?.linked ? <Button busy={busy} className="min-h-12 w-full" onClick={() => { setBusy(true); void ask(me.open ? "out" : "in"); }}>{t(me.open ? "action_clock_out" : "action_clock_in")}</Button>
        : !me && msg && <Button className="min-h-12 w-full" busy={busy} onClick={() => { setBusy(true); void ask(); }}>{t("action_try_again")}</Button>}
    </section>
  );
}

