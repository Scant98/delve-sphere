"use client";
// What every screen of the web till shares: the engine, the language, short messages, and a few large-touch parts.
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { FIRST, PosEngine } from "@/lib/pos/engine";
import { Rejected } from "@/lib/pos/ops";
import { hasText, translator, type Lang } from "@/lib/pos/text";
import { uuid } from "@/lib/client";
import type { Order } from "@/lib/types";
import { methodName } from "@/lib/pay-methods";
import { Button, cx, Modal } from "../ui";

// Each call goes to the real storage. Where it is blocked or full, saving throws and the engine refuses the command: a sale kept only in memory would vanish.
const storage = { getItem: (k: string) => localStorage.getItem(k), setItem: (k: string, v: string) => localStorage.setItem(k, v), removeItem: (k: string) => localStorage.removeItem(k) };
/** Names the window that holds the till, for browsers without Web Locks. */
export const CLAIM = "delve_pos_window", windowId = uuid();
let made: PosEngine | null = null;
export const engine = () => (made ??= new PosEngine({
  fetch: (...a) => fetch(...a), storage, newId: uuid, now: Date.now,
  holds: () => !!navigator.locks || localStorage.getItem(CLAIM) === windowId,
  stream: (url, on) => {
    const es = new EventSource(url);
    es.onopen = on.open; es.onerror = () => on.error(es.readyState === EventSource.CLOSED);
    es.addEventListener("change", (m) => on.change((m as MessageEvent<string>).data));
    return es;
  },
}));
const quiet = () => () => {};
export const usePos = () => useSyncExternalStore(typeof window === "undefined" ? quiet : engine().subscribe, () => engine().view(), () => FIRST);

// ---------- small values kept on this device ----------
const subs = new Set<() => void>();
export function keep(key: string, v: unknown) { try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch { /* this visit only */ } }
export function kept<V>(key: string, empty: V): V { try { return (JSON.parse(localStorage.getItem(key) ?? "null") as V | null) ?? empty; } catch { return empty; } }
const mine = () => `delve_pos_ui_${engine().view().me?.id ?? ""}_`;
/** State that survives closing the app, so a half-made order is still there: for the person who made it, not for the next one. */
export function useKept<V>(key: string, empty: V) {
  const [name] = useState(() => mine() + key), [v, set] = useState<V>(() => kept(name, empty));
  return [v, (n: V) => { set(n); keep(name, n); }] as const;
}
export const forgetScreens = (prefix: string) => { try { for (const k of Object.keys(localStorage)) if (k.startsWith(prefix)) localStorage.removeItem(k); } catch { /* nothing kept */ } };
export const screensOf = mine;

const LANG = "delve_pos_lang";
const lang = (): Lang => { const l = kept<Lang | null>(LANG, null); return l ?? (navigator.language.toLowerCase().startsWith("sw") ? "sw" : "en"); };
export const setLang = (l: Lang) => { keep(LANG, l); subs.forEach((f) => f()); };
const both = { en: translator("en"), sw: translator("sw") };
export function useLang() { return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, lang, () => "en" as Lang); }
export const useT = () => both[useLang()];

// ---------- messages ----------
export const Say = createContext<(text: string, bad?: boolean) => void>(() => {});
/** Runs a command and says why when it is refused. True when it was accepted. */
export function useRun() {
  const say = useContext(Say), t = useT();
  return (fn: () => void, done?: string) => {
    try { fn(); if (done) say(t(done)); return true; }
    catch (e) {
      const key = e instanceof Rejected ? `err_cmd_${e.code}` : "err_cmd_generic";
      if (!(e instanceof Rejected)) console.error(e);
      say(t(hasText(key) ? key : "err_cmd_generic"), true);
      return false;
    }
  };
}

// ---------- parts ----------
export const BIG = "min-h-14 w-full text-base";
const PATHS = {
  back: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7", plus: "M12 5v14M5 12h14", minus: "M5 12h14", bin: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13", check: "M5 12.5l4.5 4.5L19 7.5", out: "M14 8V5H5v14h9v-3M10 12h10M17 9l3 3-3 3",
  cart: "M3 4h3l2.5 11h9L20 7H7M9.5 20h.01M16.5 20h.01", search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4", share: "M12 15V4M8 8l4-4 4 4M5 13v7h14v-7", pay: "M3 7h18v11H3zM3 11h18M7 15h3", today: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6", report: "M4 20h16M7 16v-5M12 16V5M17 16v-8", lock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3", print: "M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z",
};
export const Icon = ({ d, className = "size-6" }: { d: keyof typeof PATHS; className?: string }) => (
  <svg viewBox="0 0 24 24" className={cx("shrink-0", className)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[d]} /></svg>
);
export const IconButton = ({ icon, label, onClick, className }: { icon: keyof typeof PATHS; label: string; onClick: () => void; className?: string }) => (
  <button type="button" onClick={onClick} aria-label={label} className={cx("grid size-12 shrink-0 touch-manipulation place-items-center rounded-xl text-mist transition hover:bg-raised active:bg-tint", className)}><Icon d={icon} /></button>
);
export const Chip = ({ on, children, onClick, className }: { on: boolean; children: ReactNode; onClick: () => void; className?: string }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={cx("min-h-12 shrink-0 rounded-xl px-4 text-[0.9375rem] whitespace-nowrap transition-colors", on ? "bg-tint font-semibold text-teal-hi" : "bg-raised font-medium hover:bg-tint", className)}>{children}</button>
);
/** A state as a dot and a word, never by colour alone. The text colour of `className` colours both. */
export const State = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className={cx("inline-flex items-center gap-1.5 font-medium", className)}><span className="size-2 shrink-0 rounded-full bg-current" />{children}</span>
);
/** A big amount: the figure counts, its currency stands small before it. Never on two lines. */
export const Tzs = ({ n, className }: { n: number; className?: string }) => (
  <span className={cx("tnum font-semibold whitespace-nowrap", className)}><span className="text-[0.6em] font-medium text-signal">TZS</span> {n.toLocaleString("en-US")}</span>
);
export const Note = ({ children }: { children: ReactNode }) => <p className="grid min-h-40 place-items-center px-6 text-center text-signal">{children}</p>;

export function Ask({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes: () => void; onClose: () => void }) {
  const t = useT();
  return (
    <Modal title={title} onClose={onClose}>
      <p className="mb-5 text-signal">{text}</p>
      <div className="grid grid-cols-2 gap-2"><Button className="min-h-12" onClick={onClose}>{t("action_cancel")}</Button><Button variant="danger" className="min-h-12" onClick={() => { onClose(); onYes(); }}>{action}</Button></div>
    </Modal>
  );
}
export function AskText({ title, label, start = "", action, required, max = 200, onSave, onClose }: { title: string; label: string; start?: string; action: string; required?: boolean; max?: number; onSave: (v: string) => void; onClose: () => void }) {
  const t = useT(), [v, setV] = useState(start);
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (required && !v.trim()) return; onClose(); onSave(v.trim()); }} className="space-y-4">
        <label className="block space-y-1.5"><span className="text-sm font-medium">{label}</span><input value={v} onChange={(e) => setV(e.target.value)} maxLength={max} className={INPUT} /></label>
        <div className="grid grid-cols-2 gap-2"><Button className="min-h-12" onClick={onClose}>{t("action_cancel")}</Button><Button type="submit" variant="primary" className="min-h-12" disabled={required && !v.trim()}>{action}</Button></div>
      </form>
    </Modal>
  );
}
export const INPUT = "w-full min-h-12 rounded-xl border border-transparent bg-raised px-3.5 text-base text-mist placeholder:text-signal focus:border-teal focus:outline-none";

/** What this business calls a payment method; the standard names follow the till's language. */
export const useMethodName = () => { const t = useT(), b = usePos().business; return (id: string) => methodName(b, id, (x) => t(`method_${x}`)); };
export const useTitle = () => { const t = useT(); return (o: Order, table?: string) => (o.type === "dine_in" ? t("table_title", table ?? "?") : t(o.type === "takeaway" ? "takeaway" : "counter_sale")); };
export const useAge = () => { const t = useT(); return (ms: number) => { const m = Math.max(0, Math.floor(ms / 60_000)); return m < 1 ? t("elapsed_now") : m < 60 ? t("elapsed_min", m) : t("elapsed_h_min", Math.floor(m / 60), m % 60); }; };
