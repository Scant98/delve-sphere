"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { BACK_OFFICE, type Business, type Role, type Staff } from "@/lib/types";
import { SIGN_IN_PHOTO } from "@/lib/auth-photos";
import { api } from "@/lib/client";
import { useLang, useT } from "../pos/kit";
import { ThemePicker } from "../theme";
import { Button, cx, Field, Input, Notice } from "../ui";
import { Languages, Picture, PinField, Whatsapp, whyNot, Wordmark, type AuthProps } from "./frame";

type Me = { staff: Staff; business: Business };
/** Where this person may go: the page they came for when their role opens it, else their own landing page. Never outside DELVE. */
function landing(role: Role) {
  const next = new URLSearchParams(location.search).get("next");
  const target = next && /^\/[a-z0-9/-]+$/i.test(next) && !next.startsWith("//") ? next : "/home";
  return BACK_OFFICE.includes(role) || target === "/pos" ? target : "/my-work";
}

export function SignIn({ fonts, signedIn, whatsapp }: AuthProps) {
  const t = useT(), lang = useLang(), [code, setCode] = useState(""), [username, setUsername] = useState(""), [pin, setPin] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({}), [formErr, setFormErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      try { setCode((c) => c || (new URLSearchParams(location.search).get("code") ?? localStorage.getItem("delve_code") ?? "").toUpperCase().slice(0, 20)); } catch { /* storage unavailable */ }
    }, 0);
    return () => clearTimeout(id);
  }, []);
  // Someone is signed in on this device already: offer to carry on, without taking the form away.
  useEffect(() => {
    if (!signedIn || new URLSearchParams(location.search).has("next")) return;   // a page sent them here for the PIN
    let live = true;
    api<Me>("/me").then((r) => { if (live) setMe(r); }).catch(() => { /* the session has ended: sign in */ });
    return () => { live = false; };
  }, [signedIn]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!code.trim()) er.code = "au_need_code";
    if (!username.trim()) er.username = "au_need_username";
    if (!/^\d{4,8}$/.test(pin)) er.pin = "au_need_pin";
    setErrors(er); setFormErr(null);
    if (Object.keys(er).length) { (e.target as HTMLFormElement).querySelector<HTMLInputElement>(`[data-f=${Object.keys(er)[0]}] input`)?.focus(); return; }
    setBusy(true);
    try {
      const r = await api<Me>("/auth/login", { method: "POST", body: { businessCode: code.trim().toUpperCase(), username: username.trim(), pin } });
      try { localStorage.setItem("delve_code", code.trim().toUpperCase()); } catch { /* typed again next time */ }
      window.location.replace(landing(r.staff.role));
    } catch (x) { setFormErr(whyNot(x, "au_err_denied")); setBusy(false); }
  }
  const er = (k: string) => (errors[k] ? t(errors[k]) : undefined);

  return (
    <div lang={lang} className={cx(fonts, "auth white grid min-h-dvh lg:grid-cols-[minmax(25rem,2fr)_3fr]")}>
      <main className="flex min-w-0 flex-col px-5 pt-4 pb-6 sm:px-10">
        <header className="flex items-center justify-between gap-3"><Wordmark /><Languages /></header>
        <div className="mx-auto my-auto w-full max-w-sm py-8">
          <h1 className="text-[1.75rem] leading-tight font-bold">{t("au_in_title")}</h1>
          <p className="mt-1.5 text-signal">{t("au_in_sub")}</p>
          {me && <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-line bg-raised py-2 pr-2 pl-4 text-sm"><p className="min-w-0"><span className="block truncate font-medium">{me.staff.name}</span><span className="block truncate text-signal">{me.business.name}</span></p><Button onClick={() => window.location.replace(landing(me.staff.role))}>{t("au_continue")}</Button></div>}
          <form onSubmit={submit} noValidate method="post" className="mt-6 space-y-4">
            {formErr && <Notice tone="crit">{t(formErr)}</Notice>}
            <div data-f="code"><Field label={t("au_code")} error={er("code")} hint={t("au_code_hint")}>{(id, d) => <Input id={id} name="organization" aria-describedby={d} aria-invalid={!!errors.code} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={20} autoCapitalize="characters" autoComplete="organization" spellCheck={false} className="code bg-surface tracking-wider" />}</Field></div>
            <div data-f="username"><Field label={t("au_username")} error={er("username")}>{(id, d) => <Input id={id} name="username" aria-describedby={d} aria-invalid={!!errors.username} value={username} onChange={(e) => setUsername(e.target.value)} maxLength={64} autoCapitalize="none" autoComplete="username" spellCheck={false} className="bg-surface" />}</Field></div>
            <div data-f="pin"><PinField label={t("au_pin")} value={pin} onChange={setPin} error={er("pin")} use="current-password" /></div>
            <Button type="submit" variant="primary" busy={busy} className="fp-metal hd min-h-13 w-full text-base font-semibold">{t(busy ? "au_signing_in" : "au_sign_in")}</Button>
          </form>
          <details className="mt-3 text-sm">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium text-teal-hi">{t("au_forgot")}</summary>
            <div className="space-y-2 rounded-xl bg-raised p-4 text-signal"><p>{t("au_forgot_staff")}</p><p>{t("au_forgot_owner")} {whatsapp && <Whatsapp number={whatsapp} text={t("au_wa_pin")}>{t("au_whatsapp")}</Whatsapp>}</p></div>
          </details>
          <p className="mt-4 border-t border-line pt-4 text-sm text-signal">{t("au_new")} <Link href="/signup" className="inline-flex min-h-11 items-center font-medium text-teal-hi underline underline-offset-4">{t("au_to_signup")}</Link></p>
          <nav aria-label={t("au_other")} className="grid grid-cols-2 gap-2 text-sm">{([["/pos", "au_till"], ["/clock", "au_clock"]] as const).map(([href, k]) => <a key={href} href={href} className="flex min-h-12 items-center justify-center rounded-xl border border-line px-3 text-center font-medium hover:border-teal">{t(k)}</a>)}</nav>
        </div>
        <details className="text-sm text-signal"><summary className="inline-flex min-h-11 cursor-pointer items-center">{t("au_theme")}</summary><div className="mt-1 max-w-sm"><ThemePicker compact /></div></details>
      </main>
      <Picture photo={SIGN_IN_PHOTO} className={cx("lg:sticky lg:top-0 lg:h-dvh", SIGN_IN_PHOTO ? "h-80 sm:h-[26rem]" : "hidden lg:grid lg:place-items-center lg:p-10")}>
        {SIGN_IN_PHOTO
          ? <figure className={cx("auth-glass auth-glass-photo absolute hidden w-[clamp(11.5rem,30%,19rem)] rounded-2xl p-2 lg:block", SIGN_IN_PHOTO.panel === "top-right" ? "top-7 right-7" : "bottom-8 left-8")}><Image src="/auth/till.webp" alt="" width={1230} height={826} className="rounded-xl" /><figcaption className="px-2 pt-2.5 pb-1.5 text-sm font-medium">{t("au_cap_till")}</figcaption></figure>
          : <figure className="auth-glass w-full max-w-3xl rounded-[1.75rem] p-3"><Image src="/auth/till.webp" alt={t("au_alt_till")} width={1230} height={826} priority className="rounded-[1.1rem]" /><figcaption className="hd px-3 pt-4 pb-2 text-lg font-semibold">{t("au_cap_till")}</figcaption></figure>}
      </Picture>
    </div>
  );
}
