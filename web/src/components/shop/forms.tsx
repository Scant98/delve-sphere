"use client";
import { useId, useState, type FormEvent, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { errMsg } from "@/lib/client";

type Common = { label: string; hint?: string };
export function TextField({ label, hint, ...p }: Common & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return <div className="s-field"><label htmlFor={id}>{label}</label><input id={id} aria-describedby={hint ? `${id}h` : undefined} {...p} />{hint && <small id={`${id}h`}>{hint}</small>}</div>;
}
export function AreaField({ label, hint, ...p }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return <div className="s-field"><label htmlFor={id}>{label}</label><textarea id={id} rows={3} aria-describedby={hint ? `${id}h` : undefined} {...p} />{hint && <small id={`${id}h`}>{hint}</small>}</div>;
}
/** Collects the fields by name, runs `onSend`, and shows what went wrong next to the button. */
export function SendForm({ onSend, button, done, children }: { onSend: (f: Record<string, string>) => Promise<void>; button: string; done?: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [ok, setOk] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)]));
    setBusy(true); setError(""); setOk(false);
    try { await onSend(f); setOk(true); } catch (x) { setError(errMsg(x).replace(/^\w+: /, "").replace(/^./, (c) => c.toUpperCase())); } finally { setBusy(false); }
  }
  return (
    <form className="s-form" onSubmit={submit}>
      {children}
      {error && <p role="alert" className="s-error">{error}</p>}
      {ok && done && <p role="status" className="s-ok">{done}</p>}
      <button className="s-btn s-btn-wide s-btn-tall" disabled={busy}>{busy ? "Please wait…" : button}</button>
    </form>
  );
}
