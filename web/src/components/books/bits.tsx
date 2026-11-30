"use client";
// Shared by every books screen (SPEC §11).
import Link from "next/link";
import { useCallback, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiRequestError, errMsg, uuid } from "@/lib/client";
import type { BooksInfo } from "@/lib/books";
import { useApi } from "../use-api";
import { Button, Card, cx, ErrorState, Field, Input, Loading, Notice } from "../ui";

/** 12,500 · (12,500) when negative · – when zero. For tables where the currency is stated once. */
export const num = (n: number) => (n === 0 ? "–" : n < 0 ? `(${Math.abs(n).toLocaleString("en-US")})` : n.toLocaleString("en-US"));
/** Thousandths -> "1.5". */
export const fmtQty = (q: number) => (q / 1000).toLocaleString("en-US", { maximumFractionDigits: 3 });
/** "1.5" -> 1500; null when not a number with at most 3 decimals. */
export const parseQty = (s: string): number | null => (/^\d{1,9}(\.\d{1,3})?$/.test(s.trim()) ? Math.round(Number(s.trim()) * 1000) : null);
/** "12,500" -> 12500; null when empty or not a whole number. */
export const parseMoney = (s: string): number | null => (/^\d{1,13}$/.test(s.replace(/[,\s]/g, "")) ? Number(s.replace(/[,\s]/g, "")) : null);
export const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const fmtMonth = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

export function MoneyInput({ value, onChange, ...p }: { id?: string; value: string; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; required?: boolean; "aria-label"?: string; "aria-describedby"?: string; className?: string }) {
  return <Input inputMode="numeric" autoComplete="off" {...p} className={cx("tnum", p.className)} value={value} onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 13); onChange(d ? Number(d).toLocaleString("en-US") : ""); }} />;
}
export function DateField({ label = "Date", value, onChange, min, max, hint }: { label?: string; value: string; onChange: (v: string) => void; min?: string; max?: string; hint?: string }) {
  return <Field label={label} hint={hint}>{(id, d) => <Input id={id} aria-describedby={d} type="date" required value={value} min={min} max={max} onChange={(e) => onChange(e.target.value)} />}</Field>;
}
export const Th = ({ children, right }: { children?: ReactNode; right?: boolean }) => <th scope="col" className={cx("px-3 py-2 text-xs font-medium text-signal", right && "text-right")}>{children}</th>;
export const Td = ({ children, right, strong, className }: { children?: ReactNode; right?: boolean; strong?: boolean; className?: string }) =>
  <td className={cx("px-3 py-2 align-top", right && "tnum whitespace-nowrap text-right", strong && "font-semibold", className)}>{children}</td>;
/** Scrolls inside itself on a phone; never the page. */
export const Table = ({ head, children, caption }: { head: ReactNode; children: ReactNode; caption?: string }) => (
  <div className="relative overflow-x-auto"><table className="w-full text-left text-sm">{caption && <caption className="sr-only">{caption}</caption>}<thead className="border-b border-line"><tr>{head}</tr></thead><tbody className="divide-y divide-line">{children}</tbody></table></div>
);
export const Stat = ({ label, value, tone }: { label: string; value: string; tone?: "warn" | "crit" }) => (
  <Card><p className="text-sm text-signal">{label}</p><p className={cx("tnum mt-1 text-xl font-semibold", tone === "warn" && "text-warn", tone === "crit" && "text-crit")}>{value}</p></Card>
);
export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: readonly (readonly [T, string])[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="no-print mb-4 flex flex-wrap gap-1" role="group" aria-label="View">
      {tabs.map(([t, label]) => <button key={t} type="button" aria-pressed={t === value} onClick={() => onChange(t)}
        className={cx("min-h-10 rounded-xl px-3 text-sm font-medium transition-colors", t === value ? "bg-teal/15 text-teal-hi" : "text-signal hover:bg-raised hover:text-mist")}>{label}</button>)}
    </div>
  );
}

/** One submission at a time with one id kept across retries (idempotent), so a double click or a lost reply never posts twice. */
export function useSubmit(onDone: () => void) {
  const [id, setId] = useState(uuid);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = useCallback(async (path: string, body: Record<string, unknown>, method = "POST") => {
    setBusy(true); setError(null);
    try { await api(path, { method, body }); setId(uuid()); onDone(); }
    catch (e) {
      const unsure = e instanceof ApiRequestError && (e.status === 0 || e.status >= 500);
      setError(unsure ? `${errMsg(e)} Press again without changing anything: it will not be recorded twice. To change it, close this and check the list first.` : errMsg(e));
      if (e instanceof ApiRequestError && e.status >= 400 && e.status < 500) setId(uuid());   // refused, nothing was stored
    }
    setBusy(false);
  }, [onDone]);
  return { id, busy, error, setError, submit };
}
export function FormShell({ onSubmit, busy, error, action, onCancel, children }: { onSubmit: () => void; busy: boolean; error: string | null; action: string; onCancel?: () => void; children: ReactNode }) {
  return (
    <form className="space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); onSubmit(); }}>
      {error && <Notice tone="crit">{error}</Notice>}
      {children}
      <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>{action}</Button>{onCancel && <Button onClick={onCancel}>Cancel</Button>}</div>
    </form>
  );
}
/** Loads BooksInfo and sends people to set-up when the books have not started. */
export function BooksGate({ children }: { children: (info: BooksInfo & { from: string }, reload: () => void) => ReactNode }) {
  const { data, error, reload } = useApi<BooksInfo>("/books");
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  if (!data.from) return (
    <Card className="mx-auto max-w-lg text-center">
      <h1 className="text-xl font-semibold">Set up the books first</h1>
      <p className="my-3 text-sm text-signal">Choose the day the books start and what the business owned and owed then. Sales post themselves from the till after that.</p>
      <Link href="/books" className="inline-flex min-h-11 items-center rounded-xl bg-teal px-4 text-sm font-semibold text-on-accent hover:bg-teal-hi">Set up the books</Link>
    </Card>
  );
  return <>{children(data as BooksInfo & { from: string }, reload)}</>;
}
