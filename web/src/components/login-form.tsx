"use client";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { BACK_OFFICE, type Business, type Staff } from "@/lib/types";
import { api, errMsg } from "@/lib/client";
import { ThemePicker } from "./theme";
import { Button, Field, Input, Notice } from "./ui";

export function LoginForm() {
  const [code, setCode] = useState("");
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = setTimeout(() => {
      try { setCode(localStorage.getItem("delve_code") ?? ""); } catch { /* storage unavailable */ }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!code.trim()) er.code = "Enter your business code";
    if (!username.trim()) er.username = "Enter your username";
    if (!/^\d{4,8}$/.test(pin)) er.pin = "PIN is 4 to 8 digits";
    setErrors(er);
    setFormErr(null);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await api<{ staff: Staff; business: Business }>("/auth/login", {
        method: "POST",
        body: { businessCode: code.trim().toUpperCase(), username: username.trim(), pin },
      });
      try { localStorage.setItem("delve_code", code.trim().toUpperCase()); } catch { /* ignore */ }
      const next = new URLSearchParams(location.search).get("next");
      const target = next && /^\/[a-z0-9/-]+$/i.test(next) && !next.startsWith("//") ? next : "/home";
      window.location.replace(BACK_OFFICE.includes(r.staff.role) || target === "/pos" ? target : "/my-work");
    } catch (err) {
      setFormErr(errMsg(err));
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={submit} noValidate className="w-full max-w-sm space-y-5 rounded-3xl border border-line bg-surface p-6">
        <div className="text-center">
          <Image src="/delve-wordmark.png" alt="DELVE" width={887} height={539} priority className="brand-wordmark mx-auto h-24 w-auto" />
          <h1 className="mt-1 text-xl font-semibold">Sign in to DELVE</h1>
          <p className="text-sm text-signal">Back office and My work</p>
        </div>
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        <Field label="Business code" error={errors.code}>
          {(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.code} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="organization" spellCheck={false} />}
        </Field>
        <Field label="Username" error={errors.username}>
          {(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.username} value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" spellCheck={false} />}
        </Field>
        <Field label="PIN" error={errors.pin}>
          {(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.pin} type="password" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} autoComplete="current-password" />}
        </Field>
        <Button type="submit" variant="primary" busy={busy} className="w-full">Sign in</Button>
        <details className="text-sm text-signal">
          <summary className="cursor-pointer py-1">Theme</summary>
          <div className="mt-2"><ThemePicker compact /></div>
        </details>
        <p className="flex justify-center gap-6 text-sm"><a href="/pos" className="py-2 text-signal underline hover:text-mist">Take orders and payments</a><a href="/clock" className="py-2 text-signal underline hover:text-mist">Clock in or out</a></p>
      </form>
    </main>
  );
}
