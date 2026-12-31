"use client";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");

// ---------- Buttons ----------
type Variant = "primary" | "secondary" | "danger" | "ghost";
const VARIANT: Record<Variant, string> = {
  primary: "bg-teal text-on-accent font-semibold hover:bg-teal-hi",
  secondary: "bg-raised text-mist border border-line hover:border-teal",
  danger: "bg-crit text-on-accent font-semibold hover:brightness-110",
  ghost: "text-signal hover:text-mist hover:bg-raised",
};
export function Button({ variant = "secondary", small, busy, className, children, disabled, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; small?: boolean; busy?: boolean }) {
  return (
    <button
      type="button"
      {...p}
      disabled={disabled || busy}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed",
        small ? "min-h-9 px-3 text-sm" : "min-h-11 px-4 text-sm",
        VARIANT[variant],
        className,
      )}
    >
      {busy && <Spinner className="size-4" />}
      {children}
    </button>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span role="status" aria-label="Loading" className={cx("inline-block animate-spin rounded-full border-2 border-signal/40 border-t-teal-hi", className ?? "size-5")} />;
}

// ---------- Form fields ----------
const FIELD = "w-full min-h-11 rounded-xl border border-line bg-abyss px-3 text-mist placeholder:text-signal/60 focus:border-teal disabled:opacity-60";
export function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: (id: string, describedBy?: string) => ReactNode }) {
  const id = useId();
  const dId = error || hint ? `${id}-d` : undefined;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-mist">{label}</label>
      {children(id, dId)}
      {error ? <p id={dId} role="alert" className="text-sm text-crit">{error}</p> : hint ? <p id={dId} className="text-xs text-signal">{hint}</p> : null}
    </div>
  );
}
export const Input = ({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) => <input {...p} className={cx(FIELD, className)} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cx(FIELD, className)} />;
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...p} className={cx(FIELD, "py-2", className)} />;

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx("relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50", checked ? "bg-teal" : "bg-line")}
    >
      <span className={cx("absolute top-0.5 size-6 rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

// ---------- Layout bits ----------
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <section className={cx("rounded-2xl border border-line bg-surface p-4", className)}>{children}</section>;
}

export function PageHeader({ title, sub, actions }: { title: string; sub?: string; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-mist">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-signal">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

const TONE = {
  neutral: "bg-raised text-signal border-line",
  teal: "bg-teal/15 text-teal-hi border-teal/40",
  warn: "bg-warn/15 text-warn border-warn/40",
  crit: "bg-crit/15 text-crit border-crit/40",
};
export function Badge({ tone = "neutral", children }: { tone?: keyof typeof TONE; children: ReactNode }) {
  return <span className={cx("inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap", TONE[tone])}>{children}</span>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex min-h-40 items-center justify-center gap-3 text-signal" aria-live="polite">
      <Spinner /> <span>{label}</span>
    </div>
  );
}
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex min-h-40 flex-col items-center justify-center gap-3 rounded-2xl border border-crit/40 bg-crit/10 p-6 text-center">
      <p className="text-crit">{message}</p>
      {onRetry && <Button onClick={onRetry}>Try again</Button>}
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="flex min-h-32 items-center justify-center rounded-2xl border border-dashed border-line p-6 text-center text-signal">{children}</div>;
}
export function Notice({ tone = "warn", children }: { tone?: "warn" | "crit" | "teal"; children: ReactNode }) {
  const c = { warn: "border-warn/40 bg-warn/10 text-warn", crit: "border-crit/40 bg-crit/10 text-crit", teal: "border-teal/40 bg-teal/10 text-teal-hi" }[tone];
  return <div role={tone === "crit" ? "alert" : "status"} className={cx("rounded-xl border px-3 py-2 text-sm", c)}>{children}</div>;
}

// ---------- Modal (native <dialog>: focus trap, Esc, backdrop) ----------
export function Modal({ title, onClose, children, wide, sticky }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; sticky?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) {
      d.showModal();
      // On an iPad or phone only a finger on the field opens the keyboard. A field focused from here looks ready but has none, and tapping it
      // again is not a new focus, so it stays shut. There the first tap must be the one that focuses it.
      if (!matchMedia("(pointer: coarse)").matches) d.querySelector<HTMLElement>("input:not([readonly]), select, textarea")?.focus();
    }
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); if (!sticky) onClose(); }}
      onClick={(e) => { if (e.target === ref.current && !sticky) onClose(); }}
      className={cx("m-auto max-h-[92dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl border border-line bg-surface p-0 text-mist", wide ? "max-w-2xl" : "max-w-md")}
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Button variant="ghost" small onClick={onClose} aria-label="Close">✕</Button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

export function Confirm({ title, message, action, busy, error, onConfirm, onClose }: { title: string; message: string; action: string; busy?: boolean; error?: string | null; onConfirm: () => void; onClose: () => void }) {
  return (
    <Modal title={title} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-signal">{message}</p>
        {error && <Notice tone="crit">{error}</Notice>}
        <div className="flex gap-2"><Button variant="danger" busy={busy} onClick={onConfirm}>{action}</Button><Button onClick={onClose}>Cancel</Button></div>
      </div>
    </Modal>
  );
}
