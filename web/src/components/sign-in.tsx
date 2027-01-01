"use client";
// Signing in, the same on /pos, /login and /clock. The business code stays on the device; once somebody has signed in here, the team stands below it
// as boxes, and a person taps their own and types only a PIN.
import { useEffect, useEffectEvent, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { CREW, forgetCrew, initials, keptCrew } from "@/lib/crew";
import type { T } from "@/lib/pos/text";
import type { Mate } from "@/lib/types";
import { Button, cx, Field, Input, Notice } from "./ui";

const CODE = "delve_code", never = () => () => {};
const savedCode = () => { try { return localStorage.getItem(CODE) ?? ""; } catch { return ""; } };
const GOOD = /^\d{4,8}$/;

export const Avatar = ({ name, className }: { name: string; className?: string }) => (
  <span aria-hidden="true" className={cx("accent-fill grid shrink-0 place-items-center rounded-full font-semibold", className ?? "size-11")}>{initials(name)}</span>
);

interface Props {
  t: T;
  /** Null when signed in and leaving this page; otherwise what went wrong, in words, or "" to just stay. `known`: a box was tapped, so only the PIN can be wrong. */
  onSignIn: (code: string, username: string, pin: string, known: boolean) => Promise<string | null>;
  /** This person was here a moment ago (the session ran out): straight to their PIN. */
  last?: string;
  children?: ReactNode;
}
/** Only on the device: the server does not know what is kept there. */
export function SignIn(p: Props) {
  const there = useSyncExternalStore(never, () => true, () => false);
  return there ? <Form {...p} /> : <div className="min-h-96" />;
}

function Form({ t, onSignIn, last, children }: Props) {
  const [crew, setCrew] = useState(() => keptCrew()), [code, setCode] = useState(savedCode);
  const [mate, setMate] = useState<Mate | null>(() => (crew?.code === code && crew.team.find((m) => m.username === last)) || null);
  // True: the form with a username. Typing a code never jumps to the boxes by itself, since another business's code may begin with this one.
  const [other, setOther] = useState(crew?.code !== code);
  const [username, setUsername] = useState(""), [pin, setPin] = useState(""), [show, setShow] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  const boxes = crew?.code === code.trim() ? crew : null;

  async function send(user: string, known: boolean) {
    if (busy) return;
    if (!code.trim() || !user.trim() || !GOOD.test(pin)) return setErr(t("err_fields_required"));
    setBusy(true); setErr(null);
    const bad = await onSignIn(code.trim(), user.trim(), pin, known);
    if (!bad) try { localStorage.setItem(CODE, code.trim()); } catch { /* typed again next time */ }
    if (bad === null) return;
    setBusy(false); setPin(""); setErr(bad); setCrew(keptCrew());
  }
  // Another window of this device forgot the names, has a newer list, or signed in at another business.
  useEffect(() => { const on = (e: StorageEvent) => { if (e.key === CREW || e.key === CODE || e.key === null) { const c = keptCrew(), at = savedCode(); setCrew(c); setCode(at); setMate(null); setOther(c?.code !== at); setPin(""); } }; window.addEventListener("storage", on); return () => window.removeEventListener("storage", on); }, []);
  const go = (m: Mate | null, o = false) => { setMate(m); setOther(o); setPin(""); setErr(null); };
  const lacks = (bad: boolean) => (bad && err === t("err_fields_required")) || undefined;   // which field the message is about
  const wrong = err && <Notice tone="crit">{err}</Notice>;

  if (boxes && mate) return (
    <div className="mx-auto max-w-md space-y-5">
      <button type="button" disabled={busy} onClick={() => go(null)} className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 font-medium text-teal-hi hover:bg-raised disabled:opacity-50">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>{t("login_everyone")}
      </button>
      <div className="flex flex-col items-center gap-2 text-center"><Avatar name={mate.name} className="size-16 text-xl" /><h1 className="text-2xl font-medium tracking-tight">{mate.name}</h1><p className="text-signal">{t(`role_${mate.role}`)}</p></div>
      <PinPad t={t} pin={pin} onPin={(v) => { setPin(v); setErr(null); }} onEnter={() => void send(mate.username, true)} busy={busy} />
      {wrong}
      <Button variant="primary" busy={busy} disabled={pin.length < 4} className="min-h-14 w-full text-base" onClick={() => void send(mate.username, true)}>{t(busy ? "signing_in" : "action_sign_in")}</Button>
    </div>
  );

  if (boxes && !other) return (
    <div className="space-y-6">
      {children}
      <div className="flex items-center gap-3 rounded-2xl bg-raised py-2 pr-2 pl-4">
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{boxes.business}</p><p className="text-sm text-signal">{t("field_business_code")} {boxes.code}</p></div>
        <Button variant="ghost" onClick={() => { setCode(""); go(null, true); }}>{t("login_change")}</Button>
      </div>
      <section aria-labelledby="who">
        <h1 id="who" className="mb-3 text-2xl font-medium tracking-tight">{t("login_who")}</h1>
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
          {boxes.team.map((m) => (
            <li key={m.username}><button type="button" onClick={() => go(m)} className="card flex h-full min-h-32 w-full flex-col items-center justify-center gap-2 p-3 text-center transition hover:border-teal active:scale-[0.98]">
              <Avatar name={m.name} /><span className="leading-tight font-semibold break-words">{m.name}</span><span className="text-sm text-signal">{t(`role_${m.role}`)}</span>
            </button></li>
          ))}
        </ul>
      </section>
      <Button className="min-h-12 w-full sm:w-auto sm:px-8" onClick={() => go(null, true)}>{t("login_other")}</Button>
    </div>
  );

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); void send(username, false); }} noValidate className="mx-auto max-w-md space-y-5">
      <h1 className="text-2xl font-medium tracking-tight">{t("login_title")}</h1>
      {children}
      {wrong}
      <Field label={t("field_business_code")}>{(id) => <Input id={id} aria-invalid={lacks(!code.trim())} readOnly={busy} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="organization" autoCorrect="off" spellCheck={false} />}</Field>
      <Field label={t("field_username")}>{(id) => <Input id={id} aria-invalid={lacks(!username.trim())} readOnly={busy} value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" autoCorrect="off" spellCheck={false} />}</Field>
      <Field label={t("field_pin")}>{(id) => (
        <span className="relative block"><Input id={id} aria-invalid={lacks(!GOOD.test(pin))} type={show ? "text" : "password"} inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))} autoComplete="current-password" className="pr-20" />
          <button type="button" onClick={() => setShow(!show)} className="absolute inset-y-0 right-0 px-4 text-sm font-medium text-teal-hi">{t(show ? "pin_hide" : "pin_show")}</button></span>
      )}</Field>
      <Button type="submit" variant="primary" busy={busy} className="min-h-14 w-full text-base">{t(busy ? "signing_in" : "action_sign_in")}</Button>
      {boxes ? <Button variant="ghost" disabled={busy} className="w-full" onClick={() => go(null)}>{t("login_everyone")}</Button>
        : crew ? <Button variant="ghost" disabled={busy} className="w-full" onClick={() => { forgetCrew(); setCrew(null); }}>{t("login_forget")}</Button>
        : <p className="text-center text-sm text-signal">{t("login_team_hint")}</p>}
    </form>
  );
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "<"];
/** Our own keys: an iPad's keyboard would cover half the page, and a shared device gets no saved password. A real keyboard works too. */
function PinPad({ t, pin, onPin, onEnter, busy }: { t: T; pin: string; onPin: (v: string) => void; onEnter: () => void; busy: boolean }) {
  const press = (k: string) => { if (!busy) onPin(k === "<" ? pin.slice(0, -1) : (pin + k).slice(0, 8)); };
  const typed = useEffectEvent((e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(e.key)) press(e.key); else if (e.key === "Backspace") press("<"); else if (e.key === "Enter" && pin.length >= 4) onEnter(); else return;
    e.preventDefault();
  });
  useEffect(() => { const on = (e: KeyboardEvent) => typed(e); window.addEventListener("keydown", on); return () => window.removeEventListener("keydown", on); }, []);
  return (
    <div className="mx-auto max-w-72 space-y-4">
      <p role="status" aria-label={`${t("field_pin")}: ${pin.length}`} className="flex h-6 items-center justify-center gap-3">
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={cx("size-3.5 rounded-full", i < pin.length ? "bg-teal" : "border-2 border-signal/50")} />)}
      </p>
      <div className="grid grid-cols-3 gap-2.5">
        {KEYS.map((k) => (k ? (
          <button key={k} type="button" disabled={busy} onClick={() => press(k)} aria-label={k === "<" ? t("pin_delete") : undefined} className="grid min-h-15 touch-manipulation place-items-center rounded-2xl bg-raised text-2xl font-medium transition active:bg-tint">
            {k === "<" ? <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5h11v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5" /></svg> : k}
          </button>
        ) : <span key="gap" />))}
      </div>
    </div>
  );
}
