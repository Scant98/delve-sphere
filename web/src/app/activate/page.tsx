"use client";
import { useState, type FormEvent } from "react";
import { api, errMsg } from "@/lib/client";
import { LINK_MAIN } from "@/components/office-bits";
import { Button, Field, Input, Notice } from "@/components/ui";

export default function Activation() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const { businessCode, username, credential, pin, confirm } = Object.fromEntries(new FormData(e.currentTarget));
    if (pin !== confirm) { setError("The PINs do not match."); return; }
    setBusy(true); setError("");
    try {
      await api("/auth/activate", { method: "POST", body: { businessCode, username, credential, pin } });
      setDone(true);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
  return <main className="grid min-h-dvh place-items-center p-4"><div className="card w-full max-w-md space-y-5 p-5 sm:p-7">
    <span role="img" aria-label="DELVE" className="brand-logo h-5" />
    <h1 className="text-2xl font-medium tracking-tight">Activate your DELVE account</h1>
    {done ? <><Notice tone="teal">Your PIN is ready.</Notice><a href="/login" className={LINK_MAIN + " w-full"}>Sign in to DELVE</a></> :
      <form className="space-y-4" autoComplete="off" onSubmit={submit}>
        <p className="text-signal">Use the details from DELVE once. Choose a private PIN for the web and Android app.</p>
        {error && <Notice tone="crit">{error}</Notice>}
        <Field label="Business code">{id => <Input id={id} name="businessCode" required />}</Field>
        <Field label="Owner username">{id => <Input id={id} name="username" autoCapitalize="none" required />}</Field>
        <Field label="Activation key">{id => <Input id={id} name="credential" type="password" required />}</Field>
        <Field label="New PIN (4–8 digits)">{id => <Input id={id} name="pin" type="password" inputMode="numeric" pattern="[0-9]{4,8}" autoComplete="new-password" required />}</Field>
        <Field label="Confirm PIN">{id => <Input id={id} name="confirm" type="password" inputMode="numeric" autoComplete="new-password" required />}</Field>
        <Button type="submit" variant="primary" busy={busy} className="min-h-14 w-full text-base">Set PIN</Button>
      </form>}
  </div></main>;
}
