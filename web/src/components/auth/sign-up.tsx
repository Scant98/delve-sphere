"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { PAYMENT_METHODS, type Business, type PaymentMethod, type Snapshot, type Staff } from "@/lib/types";
import { SIGN_UP_PHOTO } from "@/lib/auth-photos";
import { api, ApiRequestError } from "@/lib/client";
import { METHOD_LABEL } from "@/lib/money";
import { isManager } from "@/lib/pos/ops";
import { useLang, useT } from "../pos/kit";
import { Button, cx, Field, Input, Notice, Textarea } from "../ui";
import { Languages, Picture, PinField, Whatsapp, whyNot, Wordmark, type AuthProps } from "./frame";

type Me = { staff: Staff; business: Business };
type Key = { businessCode: string; username: string; credential: string };
type Found = { owner: string; name: string; vertical: Business["vertical"] };
type Step = "verify" | "account" | "place" | "ready";
const STEPS = ["verify", "account", "place"] as const;

/**
 * Setting up a business DELVE has registered: the owner's one-time key, a PIN of their own, then the restaurant's details.
 * The steps are the server's: a key that checks out, a key that is used up (so there is a session), and details that are saved.
 * Coming back later with that session carries on at the restaurant step.
 */
export function SignUp({ fonts, signedIn, whatsapp }: AuthProps) {
  const t = useT(), lang = useLang(), [step, setStep] = useState<Step | null>(signedIn ? null : "verify"), [me, setMe] = useState<Me | null>(null);
  const [key, setKey] = useState<Key>({ businessCode: "", username: "", credential: "" }), [found, setFound] = useState<Found | null>(null), top = useRef<HTMLHeadingElement>(null), moved = useRef(false);
  const go = (s: Step) => { moved.current = true; setStep(s); };

  useEffect(() => {
    const id = setTimeout(() => { const q = new URLSearchParams(location.search); setKey((k) => ({ ...k, businessCode: k.businessCode || (q.get("code") ?? "").toUpperCase().slice(0, 20), username: k.username || (q.get("username") ?? "").slice(0, 32) })); }, 0);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    api<Me>("/me").then((r) => { if (!live) return; if (isManager(r.staff.role)) { setMe(r); setStep("place"); } else setStep("verify"); }).catch(() => { if (live) setStep("verify"); });
    return () => { live = false; };
  }, [signedIn]);
  // A new step is announced, and the keyboard starts at its heading
  useEffect(() => { if (moved.current) { top.current?.focus(); window.scrollTo({ top: 0 }); } }, [step]);

  const at = step === "ready" ? 3 : STEPS.indexOf((step ?? "verify") as (typeof STEPS)[number]), shop = (me?.business.vertical ?? found?.vertical) === "retail";
  const title = (s: string, sub: ReactNode) => <><h1 ref={top} tabIndex={-1} className="text-[1.75rem] leading-tight font-bold outline-none">{s}</h1><p className="mt-1.5 text-signal">{sub}</p></>;
  return (
    <div lang={lang} className={cx(fonts, "auth white auth-wall grid min-h-dvh lg:grid-cols-[minmax(30rem,1fr)_1fr]")}>
      <main className="flex min-w-0 flex-col px-3 pt-3 pb-8 sm:px-8">
        <header className="mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-2"><Wordmark /><Languages /></header>
        <div className="mx-auto my-auto w-full max-w-xl py-4">
          <ol aria-label={t("au_progress")} className="auth-glass mb-4 grid grid-cols-3 gap-1 rounded-2xl p-2">
            {STEPS.map((s, i) => { const done = i < at, now = i === at; return (
              <li key={s} aria-current={now ? "step" : undefined} className={cx("flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1.5 py-1.5 text-center text-sm sm:flex-row sm:gap-2.5", now ? "bg-surface font-semibold shadow-sm" : done ? "font-medium" : "text-signal")}>
                <span aria-hidden className={cx("code grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-semibold", now || done ? "fp-metal" : "border border-signal bg-surface")}>{done ? "✓" : i + 1}</span>
                <span className="min-w-0 truncate">{t(`au_step_${s}`)}{done && <span className="sr-only"> ({t("au_done")})</span>}</span>
              </li>
            ); })}
          </ol>
          <section className="rounded-3xl border border-line bg-surface p-5 shadow-[0_24px_48px_-32px_rgb(0_24_26/0.45)] sm:p-8">
            {step === null && <p role="status" className="py-16 text-center text-signal">{t("au_loading")}</p>}
            {step === "verify" && <>{title(t("au_up_title"), t("au_up_sub"))}<Verify start={key} whatsapp={whatsapp} onDone={(k, f) => { setKey(k); setFound(f); go("account"); }} /></>}
            {step === "account" && found && <>{title(t("au_pin_title", found.owner), t("au_pin_sub", found.name))}<Account k={key} onBack={() => go("verify")} onDone={(m) => { setMe(m); setKey((x) => ({ ...x, credential: "" })); go("place"); }} /></>}
            {step === "place" && me && <>{title(t(shop ? "au_shop_title" : "au_place_title"), t("au_place_sub"))}<Place b={me.business} onSaved={(b) => { setMe({ ...me, business: b }); go("ready"); }} onSkip={() => go("ready")} /></>}
            {step === "ready" && me && <>{title(t("au_ready_title", me.business.name), t("au_ready_sub"))}<Ready me={me} onBack={() => go("place")} /></>}
          </section>
          <p className="mt-4 px-2 text-center text-sm text-signal">{me ? <>{t("au_signed_in_as", me.staff.name)} <button type="button" onClick={async () => { await api("/auth/logout", { method: "POST" }).catch(() => {}); window.location.replace("/login"); }} className="min-h-11 px-1 font-medium text-teal-hi underline underline-offset-4">{t("au_sign_out")}</button></>
            : <>{t("au_have")} <Link href="/login" className="inline-flex min-h-11 items-center px-1 font-medium text-teal-hi underline underline-offset-4">{t("au_sign_in")}</Link></>}</p>
        </div>
      </main>
      <Picture bare photo={SIGN_UP_PHOTO} className={cx("lg:sticky lg:top-0 lg:h-dvh", SIGN_UP_PHOTO ? "h-72 sm:h-[26rem]" : "hidden lg:grid lg:place-items-center lg:p-10")}>
        <figure className={cx("auth-glass rounded-[1.5rem] p-2.5", SIGN_UP_PHOTO ? cx("auth-glass-photo absolute hidden w-[clamp(11.5rem,42%,21rem)] lg:block", SIGN_UP_PHOTO.panel === "top-right" ? "top-7 right-7" : "bottom-7 left-7") : "w-full max-w-2xl")}><Image src="/auth/tables.webp" alt={t("au_alt_tables")} width={1246} height={826} className="rounded-2xl" /><figcaption className={cx("px-2.5 pt-3 pb-1.5", SIGN_UP_PHOTO ? "text-sm font-medium" : "hd text-lg font-semibold")}>{t("au_cap_tables")}</figcaption></figure>
      </Picture>
    </div>
  );
}

function Verify({ start, whatsapp, onDone }: { start: Key; whatsapp: string; onDone: (k: Key, f: Found) => void }) {
  const t = useT(), [typed, setTyped] = useState<Partial<Key>>({}), k = { ...start, ...typed }, [errors, setErrors] = useState<Partial<Key>>({}), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const set = (f: keyof Key) => (e: { target: { value: string } }) => setTyped((o) => ({ ...o, [f]: f === "businessCode" ? e.target.value.toUpperCase() : e.target.value }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    const v = { businessCode: k.businessCode.trim(), username: k.username.trim(), credential: k.credential.trim() }, er: Partial<Key> = {};
    if (!v.businessCode) er.businessCode = "au_need_code";
    if (!v.username) er.username = "au_need_username";
    if (!v.credential) er.credential = "au_need_key";
    setErrors(er); setErr(null);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const f = await api<Found>("/auth/activate/check", { method: "POST", body: v });
      try { localStorage.setItem("delve_code", v.businessCode); } catch { /* typed again at sign-in */ }
      onDone(v, f);
    } catch (x) { setErr(whyNot(x, "au_err_key")); setBusy(false); }
  }
  const er = (f: keyof Key) => (errors[f] ? t(errors[f]!) : undefined);
  return (
    <form onSubmit={submit} noValidate autoComplete="off" className="mt-6 space-y-4">
      {err && <Notice tone="crit">{t(err)}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("au_code")} error={er("businessCode")}>{(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.businessCode} value={k.businessCode} onChange={set("businessCode")} maxLength={20} autoCapitalize="characters" autoComplete="organization" spellCheck={false} className="code bg-surface tracking-wider" />}</Field>
        <Field label={t("au_username")} error={er("username")}>{(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.username} value={k.username} onChange={set("username")} maxLength={32} autoCapitalize="none" autoComplete="username" spellCheck={false} className="bg-surface" />}</Field>
      </div>
      <Field label={t("au_key")} error={er("credential")} hint={t("au_key_hint")}>{(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.credential} value={k.credential} onChange={set("credential")} maxLength={64} autoCapitalize="none" autoComplete="one-time-code" spellCheck={false} className="code bg-surface" />}</Field>
      <Button type="submit" variant="primary" busy={busy} className="fp-metal hd min-h-13 w-full text-base font-semibold">{t("au_continue")}</Button>
      <div className="space-y-2 rounded-xl bg-raised p-4 text-sm text-signal"><p><b className="font-semibold text-mist">{t("au_nokey")}</b> {t("au_nokey_text")} {whatsapp && <Whatsapp number={whatsapp} text={t("au_wa_key")}>{t("au_whatsapp")}</Whatsapp>}</p><p><b className="font-semibold text-mist">{t("au_join")}</b> {t("au_join_text")}</p></div>
    </form>
  );
}

function Account({ k, onBack, onDone }: { k: Key; onBack: () => void; onDone: (m: Me) => void }) {
  const t = useT(), [pin, setPin] = useState(""), [again, setAgain] = useState(""), [errors, setErrors] = useState<Record<string, string>>({}), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const signIn = () => api<Me>("/auth/login", { method: "POST", body: { businessCode: k.businessCode, username: k.username, pin } });
  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!/^\d{4,8}$/.test(pin)) er.pin = "au_need_pin";
    else if (pin !== again) er.again = "au_pin_differs";
    setErrors(er); setErr(null);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      try { await api("/auth/activate", { method: "POST", body: { ...k, pin } }); }
      catch (x) {
        // The key works once. If the answer to an earlier try was lost on the way, this PIN already opens the account.
        if (!(x instanceof ApiRequestError && x.status === 403 && x.code === "forbidden")) throw x;
        return onDone(await signIn().catch(() => { throw x; }));
      }
      onDone(await signIn());
    } catch (x) { setErr(whyNot(x, "au_err_key")); setBusy(false); }
  }
  const rule = (ok: boolean, s: string) => <li className={cx("flex items-center gap-2", ok ? "text-teal-hi" : "text-signal")}><span aria-hidden className="w-4 text-center">{ok ? "✓" : "•"}</span>{t(s)}</li>;
  return (
    <form onSubmit={submit} noValidate method="post" className="mt-6 space-y-4">
      {err && <Notice tone="crit">{t(err)}</Notice>}
      {/* so a password manager saves the PIN under the right name */}
      <input type="text" name="username" autoComplete="username" value={k.username} readOnly tabIndex={-1} aria-hidden className="sr-only" />
      <div className="grid gap-4 sm:grid-cols-2">
        <PinField label={t("au_new_pin")} value={pin} onChange={setPin} error={errors.pin && t(errors.pin)} use="new-password" />
        <PinField label={t("au_again")} value={again} onChange={setAgain} error={errors.again && t(errors.again)} use="new-password" />
      </div>
      <ul className="space-y-1 text-sm">{rule(/^\d{4,8}$/.test(pin), "au_rule_digits")}{rule(pin.length >= 4 && pin === again, "au_rule_same")}</ul>
      <p className="text-sm text-signal">{t("au_pin_use")}</p>
      <div className="grid grid-cols-[auto_1fr] gap-2"><Button className="min-h-13 px-5" onClick={onBack} disabled={busy}>{t("au_back")}</Button><Button type="submit" variant="primary" busy={busy} className="fp-metal hd min-h-13 text-base font-semibold">{t("au_continue")}</Button></div>
    </form>
  );
}

function Place({ b, onSaved, onSkip }: { b: Business; onSaved: (b: Business) => void; onSkip: () => void }) {
  const t = useT(), shop = b.vertical === "retail", [f, setF] = useState({ name: b.name, phone: b.phone ?? "", address: b.address ?? "", tin: b.tin ?? "", vrn: b.vrn ?? "", vat: String(b.vatRatePercent), footer: b.receiptFooter ?? "" });
  const [pays, setPays] = useState<PaymentMethod[]>(b.paymentMethods), [errors, setErrors] = useState<Record<string, string>>({}), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [more, setMore] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {}, vat = Number(f.vat);
    if (!f.name.trim()) er.name = "au_need_name";
    if (!pays.length) er.pays = "au_need_pay";
    if (!/^\d{1,2}$/.test(f.vat) || vat > 30) { er.vat = "au_need_vat"; setMore(true); }
    setErrors(er); setErr(null);
    if (Object.keys(er).length) return;
    setBusy(true);
    try { onSaved(await api<Business>("/business", { method: "PATCH", body: { name: f.name, phone: f.phone, address: f.address, tin: f.tin, vrn: f.vrn, receiptFooter: f.footer, vatRatePercent: vat, paymentMethods: pays } })); }
    catch (x) { setErr(whyNot(x, "au_err_server")); setBusy(false); }
  }
  const text = (k: keyof typeof f, label: string, max: number, p: { hint?: string; auto?: string; mode?: "tel" | "numeric" } = {}) => <Field label={t(label)} error={errors[k] && t(errors[k])} hint={p.hint && t(p.hint)}>{(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors[k]} value={f[k]} onChange={set(k)} maxLength={max} autoComplete={p.auto ?? "off"} inputMode={p.mode} className="bg-surface" />}</Field>;
  return (
    <form onSubmit={submit} noValidate className="mt-6 space-y-5">
      {err && <Notice tone="crit">{t(err)}</Notice>}
      <div className="grid gap-4 sm:grid-cols-2">{text("name", shop ? "au_shop_name" : "au_name", 100, { auto: "organization" })}{text("phone", "au_phone", 40, { auto: "tel", mode: "tel", hint: "au_phone_hint" })}</div>
      <dl className="flex flex-wrap gap-x-8 gap-y-1 text-sm">{([["au_type", t(shop ? "au_type_shop" : "au_type_restaurant")], ["au_country", t("au_country_tz")], ["au_code", b.code]] as const).map(([k, v]) => <div key={k}><dt className="text-signal">{t(k)}</dt><dd className={cx("font-medium", k === "au_code" && "code tracking-wider")}>{v}</dd></div>)}</dl>
      <fieldset>
        <legend className="text-sm font-medium">{t("au_pays")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">{PAYMENT_METHODS.map((m) => { const on = pays.includes(m); return <button key={m} type="button" aria-pressed={on} onClick={() => setPays(on ? pays.filter((x) => x !== m) : [...pays, m])} className={cx("inline-flex min-h-11 items-center gap-2 rounded-xl border px-3.5 text-sm font-medium", on ? "border-teal-hi bg-teal/10 text-teal-hi" : "border-line text-signal hover:border-teal")}><span aria-hidden>{on ? "✓" : "+"}</span>{m === "cash" ? t("method_cash") : m === "card" ? t("method_card") : METHOD_LABEL[m]}</button>; })}</div>
        {errors.pays && <p role="alert" className="mt-2 text-sm text-crit">{t(errors.pays)}</p>}
      </fieldset>
      <details open={more} onToggle={(e) => setMore(e.currentTarget.open)} className="rounded-2xl border border-line">
        <summary className="flex min-h-13 cursor-pointer items-center justify-between gap-3 px-4 font-medium">{t("au_more")}<span className="text-sm font-normal text-signal">{t("au_optional")}</span></summary>
        <div className="grid gap-4 border-t border-line p-4 sm:grid-cols-2">
          <div className="sm:col-span-2">{text("address", "au_address", 200, { auto: "street-address" })}</div>
          {text("tin", "au_tin", 40)}{text("vrn", "au_vrn", 40)}{text("vat", "au_vat", 2, { mode: "numeric", hint: "au_vat_hint" })}
          <div className="sm:col-span-2"><Field label={t("au_footer")}>{(id) => <Textarea id={id} rows={2} value={f.footer} onChange={set("footer")} maxLength={300} className="bg-surface" />}</Field></div>
        </div>
      </details>
      <div className="flex flex-wrap-reverse gap-2"><Button variant="ghost" className="min-h-13 px-5" onClick={onSkip} disabled={busy}>{t("au_later")}</Button><Button type="submit" variant="primary" busy={busy} className="fp-metal hd min-h-13 flex-1 text-base font-semibold">{t("au_finish")}</Button></div>
    </form>
  );
}

/** What to do first, ticked off from what the business really has. */
function Ready({ me, onBack }: { me: Me; onBack: () => void }) {
  const t = useT(), b = me.business, [s, setS] = useState<Snapshot | null>(null);
  useEffect(() => { let live = true; api<Snapshot>("/snapshot").then((r) => { if (live) setS(r); }).catch(() => { /* the links work without the ticks */ }); return () => { live = false; }; }, []);
  const team = s ? s.staff.filter((x) => x.active && x.id !== me.staff.id).length : 0, items: { href: string; label: string; have: number; n: string }[] = [
    { href: "/menu", label: b.vertical === "retail" ? "au_do_products" : "au_do_menu", have: s?.products.length ?? 0, n: "au_n_products" },
    ...(b.modules.includes("waiter") ? [{ href: "/tables", label: "au_do_tables", have: s?.tables.length ?? 0, n: "au_n_tables" }] : []),
    { href: "/staff", label: "au_do_staff", have: team, n: "au_n_staff" },
    { href: "/pos", label: "au_do_sell", have: s?.orders.length ?? 0, n: "au_n_orders" },
  ];
  return (
    <div className="mt-6 space-y-5">
      <ul className="divide-y divide-line rounded-2xl border border-line">{items.map((x) => (
        <li key={x.href}><a href={x.href} className="flex min-h-16 items-center gap-3.5 px-4 py-2 first:rounded-t-2xl hover:bg-raised"><span aria-hidden className={cx("grid size-7 shrink-0 place-items-center rounded-full text-sm", x.have ? "fp-metal" : "border border-signal")}>{x.have ? "✓" : ""}</span><span className="min-w-0 flex-1"><span className="block font-medium">{t(x.label)}</span>{x.have > 0 && <span className="block text-sm text-signal">{t(x.n, x.have)}</span>}</span><span aria-hidden className="text-teal-hi">→</span></a></li>
      ))}</ul>
      <p className="rounded-xl bg-raised p-4 text-sm text-signal">{t("au_keep_code")} <b className="code text-base font-semibold tracking-wider text-mist">{b.code}</b></p>
      <div className="grid grid-cols-[auto_1fr] gap-2"><Button className="min-h-13 px-5" onClick={onBack}>{t("au_back")}</Button><a href="/home" className="fp-metal hd inline-flex min-h-13 items-center justify-center rounded-xl px-4 font-semibold">{t("au_dashboard")}</a></div>
    </div>
  );
}
