"use client";
import "../white.css";
import "./auth.css";
import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { AuthPhoto } from "@/lib/auth-photos";
import { ApiRequestError } from "@/lib/client";
import { setLang, useLang, useT } from "../pos/kit";
import { cx, Field, Input } from "../ui";

export interface AuthProps { fonts: string; signedIn: boolean; whatsapp: string }

export const Wordmark = () => <Link href="/" className="inline-flex min-h-11 items-center rounded-lg"><Image src="/site/logo-ink.png" alt="DELVE" width={642} height={96} priority className="h-[22px] w-auto" /></Link>;

export function Languages() {
  const t = useT(), lang = useLang();
  return <div role="group" aria-label={t("language")} className="flex">{(["en", "sw"] as const).map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)} className={cx("min-h-11 min-w-11 rounded-lg px-2 text-sm font-medium", l === lang ? "text-teal-hi underline underline-offset-4" : "text-signal hover:text-mist")}>{l === "en" ? "English" : "Kiswahili"}</button>)}</div>;
}

/** A PIN that can be shown while typing. `use` tells the password manager whether to fill one in or to save a new one. */
export function PinField({ label, value, onChange, error, hint, use, autoFocus }: { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; use: "current-password" | "new-password"; autoFocus?: boolean }) {
  const t = useT(), [shown, setShown] = useState(false);
  return (
    <Field label={label} error={error} hint={hint}>
      {(id, d) => (
        <div className="relative">
          <Input id={id} name={use === "current-password" ? "password" : id} aria-describedby={d} aria-invalid={!!error} type={shown ? "text" : "password"} inputMode="numeric" maxLength={8} autoComplete={use} autoFocus={autoFocus} spellCheck={false}
            value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} className={cx("bg-surface pr-24", shown && "code")} />
          <button type="button" onClick={() => setShown(!shown)} aria-pressed={shown} aria-controls={id} className="absolute inset-y-0.5 right-0.5 min-w-20 rounded-lg px-3 text-sm font-medium text-teal-hi hover:bg-raised">{t(shown ? "au_hide" : "au_show")}</button>
        </div>
      )}
    </Field>
  );
}

/** What went wrong, in the reader's language. */
export function whyNot(e: unknown, denied: string): string {
  if (!(e instanceof ApiRequestError)) return "au_err_server";
  if (e.status === 0) return "au_err_offline";
  if (e.code === "suspended") return "au_err_paused";
  if (e.status === 429) return "au_err_limited";
  return e.status === 401 || e.status === 403 || e.status === 400 ? denied : "au_err_server";
}

export const Whatsapp = ({ number, text, children }: { number: string; text: string; children: ReactNode }) => <a href={`https://wa.me/${number}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener" className="font-medium text-teal-hi underline underline-offset-4">{children}</a>;

/** The picture side: the photograph when there is one, else the warm wall. What floats over it is given as children. */
export function Picture({ photo, bare, children, className }: { photo: AuthPhoto | null; /** the page already has the wall */ bare?: boolean; children: ReactNode; className?: string }) {
  const lang = useLang();
  return (
    <div className={cx("relative isolate overflow-hidden", !photo && !bare && "auth-wall", className)}>
      {photo && <>
        <Image src={photo.src} alt={photo.alt[lang]} fill priority sizes="(min-width: 1024px) 60vw, 100vw" quality={75} className="-z-10 hidden object-cover lg:block" style={{ objectPosition: photo.focus.desktop }} />
        <Image src={photo.src} alt={photo.alt[lang]} fill sizes="100vw" quality={75} className="-z-10 object-cover lg:hidden" style={{ objectPosition: photo.focus.phone }} />
      </>}
      {children}
    </div>
  );
}
