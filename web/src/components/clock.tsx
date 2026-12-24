"use client";
// /clock (SPEC §12): sign in, clock in or out, signed out again. Any role. Phone first.
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AttendanceMe, ClockResult } from "@/lib/attendance";
import { api, ApiRequestError, errMsg, fmtTime, uuid } from "@/lib/client";
import { Button, Field, Input, Notice } from "./ui";

type Step = { at: "form" } | { at: "ready"; me: AttendanceMe; id: string } | { at: "done"; text: string };
const signOut = () => api("/auth/logout", { method: "POST" }).catch(() => {});

export function ClockForm() {
  const [code, setCode] = useState("");
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step>({ at: "form" });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const id = setTimeout(() => {
      try { setCode(localStorage.getItem("delve_code") ?? ""); } catch { /* storage unavailable */ }
    }, 0);
    return () => clearTimeout(id);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Back to an empty form after `ms`, signed out. */
  function resetIn(ms: number) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void signOut(); setStep({ at: "form" }); setUsername(""); setPin(""); setFormErr(null); }, ms);
  }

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
      await api("/auth/login", { method: "POST", body: { clockOnly: true, businessCode: code.trim().toUpperCase(), username: username.trim(), pin } });
      try { localStorage.setItem("delve_code", code.trim().toUpperCase()); } catch { /* ignore */ }
      const me = await api<AttendanceMe>("/attendance/me");
      if (!me.linked) {
        await signOut();
        setPin("");
        setFormErr("Your login is not linked to a person yet. Ask a manager to link it in People & pay.");
      } else {
        setStep({ at: "ready", me, id: uuid() });
        resetIn(60_000);                       // walked away without pressing: sign out
      }
    } catch (err) {
      setFormErr(errMsg(err));
    }
    setBusy(false);
  }

  async function clock(me: AttendanceMe, id: string) {
    setBusy(true);
    setFormErr(null);
    const action = me.open ? "out" : "in";
    try {
      const r = await api<ClockResult>("/attendance/clock", { method: "POST", body: { id, action } });
      const t = fmtTime(action === "in" ? r.record.inAt : r.record.outAt ?? Date.now());
      setStep({ at: "done", text: action === "in" ? `${me.name}, you are in at ${t}.` : `${me.name}, you are out at ${t}.` });
      void signOut();
      resetIn(5_000);
    } catch (err) {
      const code = err instanceof ApiRequestError ? err.code : "";
      setFormErr(code === "not_linked" ? "Your login is not linked to a person yet. Ask a manager to link it in People & pay."
        : code === "already_in" || code === "not_in" ? "Your state changed on another device. Sign in again to see it." : errMsg(err));
      if (code) { void signOut(); resetIn(5_000); }
    }
    setBusy(false);
  }

  const cancel = () => { clearTimeout(timer.current); void signOut(); setStep({ at: "form" }); setPin(""); setFormErr(null); };

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-sm space-y-5 rounded-3xl border border-line bg-surface p-6">
        <div className="text-center">
          <Image src="/delve-wordmark.png" alt="DELVE" width={887} height={539} priority className="brand-wordmark mx-auto h-20 w-auto" />
          <h1 className="mt-1 text-xl font-semibold">Clock in or out</h1>
        </div>
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        {step.at === "form" && (
          <form onSubmit={submit} noValidate className="space-y-5">
            <Field label="Business code" error={errors.code}>
              {(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.code} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="organization" spellCheck={false} />}
            </Field>
            <Field label="Username" error={errors.username}>
              {(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.username} value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" spellCheck={false} />}
            </Field>
            <Field label="PIN" error={errors.pin}>
              {(id, d) => <Input id={id} aria-describedby={d} aria-invalid={!!errors.pin} type="password" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} autoComplete="current-password" />}
            </Field>
            <Button type="submit" variant="primary" busy={busy} className="min-h-14 w-full text-base">Continue</Button>
          </form>
        )}
        {step.at === "ready" && (
          <div className="space-y-4 text-center">
            <p className="text-lg">{step.me.name}, you are {step.me.open ? "in" : "out"}.</p>
            <Button variant="primary" busy={busy} className="min-h-16 w-full text-lg" onClick={() => clock(step.me, step.id)}>
              {step.me.open ? `Clock out, in since ${fmtTime(step.me.open.inAt)}` : "Clock in"}
            </Button>
            <Button variant="ghost" className="w-full" onClick={cancel}>Cancel</Button>
          </div>
        )}
        {step.at === "done" && (
          <div className="space-y-2 text-center" role="status">
            <p className="text-lg font-semibold text-teal-hi">{step.text}</p>
            <p className="text-sm text-signal">You are signed out.</p>
          </div>
        )}
        <p className="text-center text-sm"><Link href="/login" className="text-signal underline hover:text-mist">Back-office sign in</Link></p>
      </div>
    </main>
  );
}
