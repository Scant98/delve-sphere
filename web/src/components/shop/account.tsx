"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import type { StoreCustomer } from "@/lib/store";
import { SendForm, TextField } from "./forms";

export function SignInOrJoin({ next, whatsappHref, byEmail }: { next: string; whatsappHref: string; byEmail: boolean }) {
  const [joining, setJoining] = useState(false), [forgot, setForgot] = useState(false), router = useRouter();
  const go = () => { router.replace(next); router.refresh(); };
  return (
    <div className="s-auth">
      <div className="s-tabs" role="group" aria-label="Account"><button type="button" aria-pressed={!joining} onClick={() => { setJoining(false); setForgot(false); }}>Sign in</button><button type="button" aria-pressed={joining} onClick={() => setJoining(true)}>Create account</button></div>
      {joining ? (
        <SendForm key="join" button="Create account" onSend={async (f) => { await api("/store/account", { method: "POST", body: f }); go(); }}>
          <TextField label="Full name or business name" name="name" autoComplete="name" required maxLength={120} />
          <TextField label="Phone number" name="phone" type="tel" autoComplete="tel" required placeholder="0746 822 307" hint="You use it to sign in and to track orders." />
          <TextField label="Email (optional)" name="email" type="email" autoComplete="email" hint={byEmail ? "For order updates, and to set a new password if you forget it." : undefined} />
          <TextField label="Password" name="password" type="password" autoComplete="new-password" required minLength={8} hint="At least 8 characters." />
        </SendForm>
      ) : forgot ? (
        <SendForm key="forgot" button="Email me a link" done="If this account has an email address, a link is on its way. It works for one hour. Check your spam folder too." onSend={async (f) => { await api("/store/account/reset", { method: "POST", body: f }); }}>
          <TextField label="Phone number or email" name="login" autoComplete="username" required />
          <p className="s-note">No email on your account? <a className="s-link" href={whatsappHref} target="_blank" rel="noopener">Message us</a> and we send you a link.</p>
        </SendForm>
      ) : (
        <SendForm key="in" button="Sign in" onSend={async (f) => { await api("/store/account/session", { method: "POST", body: f }); go(); }}>
          <TextField label="Phone number or email" name="login" autoComplete="username" required />
          <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
          {byEmail ? <button type="button" className="s-link justify-self-start" onClick={() => setForgot(true)}>Forgot your password?</button>
            : <p className="s-note">Forgot your password? <a className="s-link" href={whatsappHref} target="_blank" rel="noopener">Message us</a> and we send you a link to set a new one.</p>}
        </SendForm>
      )}
    </div>
  );
}
export function Profile({ customer: c }: { customer: StoreCustomer }) {
  const router = useRouter();
  return (
    <>
      <details className="s-box"><summary>Your details</summary>
        <SendForm button="Save" done="Saved." onSend={async (f) => { await api("/store/account", { method: "PATCH", body: f }); router.refresh(); }}>
          <TextField label="Name" name="name" defaultValue={c.name} required autoComplete="name" />
          <TextField label="Phone number" name="phone" type="tel" defaultValue={`+${c.phone}`} required autoComplete="tel" />
          <TextField label="Email" name="email" type="email" defaultValue={c.email} autoComplete="email" />
          <TextField label="Town or city" name="city" defaultValue={c.city} autoComplete="address-level2" />
          <TextField label="Delivery address" name="address" defaultValue={c.address} autoComplete="street-address" />
        </SendForm>
      </details>
      <details className="s-box"><summary>Change password</summary>
        <SendForm button="Change password" done="Password changed. Other devices were signed out." onSend={async (f) => { await api("/store/account/password", { method: "POST", body: f }); }}>
          <TextField label="Current password" name="current" type="password" autoComplete="current-password" required />
          <TextField label="New password" name="password" type="password" autoComplete="new-password" required minLength={8} />
        </SendForm>
      </details>
      <button type="button" className="s-link" onClick={async () => { await api("/store/account/session", { method: "DELETE" }).catch(() => {}); router.refresh(); }}>Sign out</button>
    </>
  );
}
export function ResetForm({ token }: { token: string }) {
  const [done, setDone] = useState(false);
  if (done) return <p className="s-ok" role="status">Your new password is set and you are signed in. <Link className="s-link" href="/hardware/account">Go to your account</Link></p>;
  return <div className="s-auth"><SendForm button="Set password" onSend={async (f) => { await api("/store/account/password", { method: "PUT", body: { token, password: f.password } }); setDone(true); }}>
    <TextField label="New password" name="password" type="password" autoComplete="new-password" required minLength={8} hint="At least 8 characters." /></SendForm></div>;
}
