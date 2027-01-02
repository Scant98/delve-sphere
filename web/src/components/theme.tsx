"use client";
import { useEffect, useSyncExternalStore } from "react";
import { cx } from "./ui";

// SPEC §9. Swatches are the real tokens of each theme (background, surface, accent, text).
export type ThemeId = "system" | "delve" | "carbon" | "deep" | "steel" | "mist";
const THEMES: { id: ThemeId; label: string; sub: string; sw: [string, string, string, string] }[] = [
  { id: "delve", label: "Delve", sub: "White and deep green (default)", sw: ["#ffffff", "#eef5f2", "#003b33", "#0f1f1b"] },
  { id: "carbon", label: "Carbon", sub: "DELVE dark", sw: ["#00181a", "#041f21", "#00989b", "#dcdedd"] },
  { id: "deep", label: "Deep Teal", sub: "Dark, teal surfaces", sw: ["#00383a", "#004749", "#19b5b8", "#f1f3f2"] },
  { id: "steel", label: "Steel", sub: "Dark, neutral grey", sw: ["#14191a", "#1c2223", "#00989b", "#dcdedd"] },
  { id: "mist", label: "Mist", sub: "Light, for bright rooms", sw: ["#e9ebea", "#ffffff", "#007a7d", "#00181a"] },
];
const KEY = "delve_theme";
const BG: Record<string, string> = Object.fromEntries(THEMES.map((t) => [t.id, t.sw[0]]));
const lightMq = () => matchMedia("(prefers-color-scheme: light)");

function read(): ThemeId {
  try { const t = localStorage.getItem(KEY); if (t === "system" || THEMES.some((x) => x.id === t)) return t as ThemeId; } catch { /* storage unavailable */ }
  return "delve";
}
function apply(t: ThemeId) {
  const r = t === "system" ? (lightMq().matches ? "delve" : "carbon") : t;
  if (r === "carbon") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = r;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", r === "delve" ? "#003b33" : BG[r]);
}

// Tiny store so every picker on the page (and other tabs) stays in sync.
const subs = new Set<() => void>();
function subscribe(fn: () => void) {
  subs.add(fn);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { apply(read()); fn(); } };
  window.addEventListener("storage", onStorage);
  return () => { subs.delete(fn); window.removeEventListener("storage", onStorage); };
}
function setTheme(t: ThemeId) {
  try { localStorage.setItem(KEY, t); } catch { /* still applies for this page */ }
  apply(t);
  subs.forEach((f) => f());
}

function Swatch({ sw }: { sw: readonly string[] }) {
  return (
    <span aria-hidden="true" className="flex h-12 overflow-hidden rounded-lg border border-line" style={{ background: sw[0] }}>
      <span className="m-1.5 flex flex-1 items-center gap-1.5 rounded-md px-2" style={{ background: sw[1] }}>
        <span className="h-1.5 flex-1 rounded-full" style={{ background: sw[3] }} />
        <span className="h-4 w-7 rounded-md" style={{ background: sw[2] }} />
      </span>
    </span>
  );
}

/** Theme chooser: applies instantly, persists per device, `system` follows the OS live. */
export function ThemePicker({ compact }: { compact?: boolean }) {
  const theme = useSyncExternalStore(subscribe, read, () => "delve" as ThemeId);
  useEffect(() => {
    const mq = lightMq();
    const on = () => { if (read() === "system") apply("system"); };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const opts = [...THEMES, { id: "system" as ThemeId, label: "System", sub: "Delve by day, Carbon when the device is dark", sw: null }];
  return (
    <div role="radiogroup" aria-label="Theme" className={cx("grid gap-2", compact ? "grid-cols-6" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6")}>
      {opts.map((t) => (
        <label key={t.id} title={compact ? t.label : undefined} className={cx("cursor-pointer rounded-xl border p-2 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-hi", theme === t.id ? "border-teal bg-teal/10" : "border-line hover:border-teal")}>
          <input type="radio" name="delve-theme" className="sr-only" checked={theme === t.id} onChange={() => setTheme(t.id)} aria-label={compact ? t.label : undefined} />
          {t.sw ? <Swatch sw={t.sw} /> : (
            <span aria-hidden="true" className="flex h-12 overflow-hidden rounded-lg border border-line">
              <span className="flex-1" style={{ background: THEMES[0].sw[1] }} /><span className="flex-1" style={{ background: THEMES[1].sw[0] }} />
            </span>
          )}
          {!compact && <span className="mt-2 block text-sm font-medium">{t.label}</span>}
          {!compact && <span className="block text-xs text-signal">{t.sub}</span>}
        </label>
      ))}
    </div>
  );
}
