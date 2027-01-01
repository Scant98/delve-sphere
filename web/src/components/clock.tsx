"use client";
// /clock (SPEC §12): sign in, clock in or out, signed out again. Any role. Phone first.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { AttendanceMe, ClockResult } from "@/lib/attendance";
import { api, ApiRequestError, errMsg, fmtTime, uuid } from "@/lib/client";
import { keepCrew } from "@/lib/crew";
import { translator } from "@/lib/pos/text";
import type { Business, Mate } from "@/lib/types";
import { Avatar, SignIn } from "./sign-in";
import { Button, Notice } from "./ui";

const t = translator("en");

type Step = { at: "form" } | { at: "ready"; me: AttendanceMe; id: string } | { at: "done"; text: string };
const signOut = () => api("/auth/logout", { method: "POST" }).catch(() => {});

export function ClockForm() {
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<Step>({ at: "form" });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Back to the sign-in after `ms`, signed out. */
  function resetIn(ms: number) {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { void signOut(); setStep({ at: "form" }); setFormErr(null); }, ms);
  }

  async function signIn(businessCode: string, username: string, pin: string, known: boolean) {
    setFormErr(null);
    try {
      const r = await api<{ business: Business; team?: Mate[] }>("/auth/login", { method: "POST", body: { clockOnly: true, businessCode, username, pin } });
      keepCrew(r.business, r.team);
      const me = await api<AttendanceMe>("/attendance/me");
      if (!me.linked) { await signOut(); return "Your login is not linked to a person yet. Ask a manager to link it in People & pay."; }
      setStep({ at: "ready", me, id: uuid() });
      resetIn(60_000);                         // walked away without pressing: sign out
      return null;
    } catch (e) {
      return e instanceof ApiRequestError && e.status === 401 ? t(known ? "err_wrong_pin" : "err_invalid_credentials") : errMsg(e);
    }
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

  const cancel = () => { clearTimeout(timer.current); void signOut(); setStep({ at: "form" }); setFormErr(null); };

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-3xl flex-col gap-8 px-6 py-8 sm:py-10">
      <span role="img" aria-label="DELVE" className="brand-logo h-5 self-start" />
      <div className="my-auto space-y-5">
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        {step.at === "form" && <SignIn t={t} onSignIn={signIn}><p className="text-signal">Clock in or out</p></SignIn>}
        {step.at === "ready" && (
          <div className="mx-auto max-w-md space-y-5 text-center">
            <Avatar name={step.me.name ?? ""} className="mx-auto size-16 text-xl" />
            <p className="text-xl font-medium">{step.me.name}, you are {step.me.open ? "in" : "out"}.</p>
            <Button variant="primary" busy={busy} className="min-h-16 w-full text-lg!" onClick={() => clock(step.me, step.id)}>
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
      </div>
      <p className="text-sm"><Link href="/login" className="py-2 font-medium text-teal-hi hover:underline">Back-office sign in</Link></p>
    </main>
  );
}
