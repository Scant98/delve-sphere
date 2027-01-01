"use client";
// Shared by every books screen (SPEC §11).
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiRequestError, errMsg, uuid } from "@/lib/client";
import type { BooksInfo } from "@/lib/books";
import { useApi } from "../use-api";
import { chip, LINK_MAIN } from "../office-bits";
import { Button, Card, cx, ErrorState, Field, Input, Loading, Notice, Toggle } from "../ui";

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
/** A card's title, what it is about, and its own buttons at the right. */
export const Head = ({ title, sub, id, children }: { title: string; sub?: ReactNode; id?: string; children?: ReactNode }) => (
  <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
    <div className="max-w-xl"><h2 id={id} className="text-lg font-medium">{title}</h2>{sub && <p className="mt-0.5 text-sm text-signal">{sub}</p>}</div>
    {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
  </div>
);
/** `wide`: only from 1024 px; an iPad beside the menu has no more room than a phone. Below that it stands in a `Sub narrow` under the name. */
export const Th = ({ children, right, wide, className }: { children?: ReactNode; right?: boolean; wide?: boolean; className?: string }) =>
  <th scope="col" className={cx("px-3 pb-2 align-bottom text-xs font-medium text-signal", right && "text-right", wide && "wide not-print:max-lg:hidden", className)}>{children}</th>;
export const Td = ({ children, right, strong, wide, className }: { children?: ReactNode; right?: boolean; strong?: boolean; wide?: boolean; className?: string }) =>
  <td className={cx("px-3 py-2.5", right && "tnum whitespace-nowrap text-right", strong && "font-semibold", wide && "wide not-print:max-lg:hidden", className)}>{children}</td>;
/** The small second line of a cell. */
export const Sub = ({ children, narrow }: { children: ReactNode; narrow?: boolean }) => <span className={cx("block text-xs font-normal text-signal", narrow && "lg:hidden print:hidden")}>{children}</span>;
/** The last cell of a row: its buttons, above each other on a phone. */
export const Act = ({ children }: { children?: ReactNode }) => <td className="w-px py-1 pl-1"><div className="-mr-3 flex items-center justify-end gap-1 whitespace-nowrap max-sm:flex-col max-sm:items-end">{children}</div></td>;
/** As wide as the card around it. Scrolls inside itself on a phone; never the page. */
export const Table = ({ head, children, caption }: { head: ReactNode; children: ReactNode; caption?: string }) => (
  <div className="relative -mx-4 overflow-x-auto last:-mb-2 sm:-mx-5">
    <table className="w-full text-left text-sm [&_tr>:first-child]:pl-4 [&_tr>:last-child]:pr-4 sm:[&_tr>:first-child]:pl-5 sm:[&_tr>:last-child]:pr-5 not-print:max-lg:[&_.wide:first-child+*]:pl-4 not-print:sm:max-lg:[&_.wide:first-child+*]:pl-5">
      {caption && <caption className="sr-only">{caption}</caption>}<thead className="border-b border-line"><tr>{head}</tr></thead><tbody className="divide-y divide-line">{children}</tbody>
    </table>
  </div>
);
/** A name and its figure, inside a <dl>. */
export const Row = ({ label, strong, children }: { label: ReactNode; strong?: boolean; children: ReactNode }) => (
  <div className={cx("flex items-baseline justify-between gap-4 text-sm", strong && "font-semibold")}><dt className={strong ? undefined : "text-signal"}>{label}</dt><dd className="tnum text-right">{children}</dd></div>
);
/** The whole row works the switch, which alone is small for a finger. */
export const SwitchRow = ({ label, hint, ...p }: { label: string; hint?: ReactNode; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void }) => (
  <label className="flex min-h-11 items-center justify-between gap-4"><span className="text-sm font-medium">{label}{hint && <Sub>{hint}</Sub>}</span><Toggle label={label} {...p} /></label>
);
/** Chips in one line; on a phone the line slides, and the chosen one is always in view. */
export function Tabs<T extends string>({ tabs, value, onChange, label = "View" }: { tabs: readonly (readonly [T, string])[]; value: T; onChange: (t: T) => void; label?: string }) {
  const line = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = line.current, on = el?.querySelector<HTMLElement>("[aria-pressed=true]"); if (el && on) el.scrollLeft = on.offsetLeft - 16; }, [value]);
  return (
    <div ref={line} className="no-print no-scrollbar relative -mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label={label}>
      {tabs.map(([t, name]) => <button key={t} type="button" aria-pressed={t === value} onClick={() => onChange(t)} className={chip(t === value)}>{name}</button>)}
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
      <div className="flex gap-2 pt-1"><Button type="submit" variant="primary" busy={busy} className="max-sm:flex-1">{action}</Button>{onCancel && <Button onClick={onCancel}>Cancel</Button>}</div>
    </form>
  );
}
/** Loads BooksInfo and sends people to set-up when the books have not started. */
export function BooksGate({ children }: { children: (info: BooksInfo & { from: string }, reload: () => void) => ReactNode }) {
  const { data, error, reload } = useApi<BooksInfo>("/books");
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  if (!data.from) return (
    <Card className="mx-auto mt-6 max-w-lg py-10 text-center">
      <h1 className="text-2xl font-medium tracking-tight">Set up the books first</h1>
      <p className="mx-auto mt-2 mb-6 max-w-sm text-signal">Choose the day the books start and what the business owned and owed then. Sales post themselves from the till after that.</p>
      <Link href="/books" className={LINK_MAIN}>Set up the books</Link>
    </Card>
  );
  return <>{children(data as BooksInfo & { from: string }, reload)}</>;
}
