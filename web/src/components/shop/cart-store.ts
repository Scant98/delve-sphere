"use client";
// The cart is a list of product ids and quantities in this browser. Prices always come from the server.
import { useSyncExternalStore } from "react";

export interface CartLine { id: string; qty: number }
const KEY = "delve_cart", EMPTY: CartLine[] = [];
let raw: string | null = null, lines = EMPTY;
const listeners = new Set<() => void>();
function read() {
  let now: string | null = null;
  try { now = localStorage.getItem(KEY); } catch { /* storage blocked: keep what is in memory */ return lines; }
  if (now !== raw) {
    raw = now;
    try {
      const v: unknown = JSON.parse(now ?? "[]");
      lines = Array.isArray(v) ? v.filter((l): l is CartLine => typeof l?.id === "string" && Number.isInteger(l.qty) && l.qty > 0 && l.qty <= 9999).slice(0, 100) : EMPTY;
    } catch { lines = EMPTY; }
  }
  return lines;
}
function write(next: CartLine[]) {
  lines = next; raw = JSON.stringify(next);
  try { localStorage.setItem(KEY, raw); } catch { /* memory only */ }
  listeners.forEach((f) => f());
}
function subscribe(f: () => void) {
  listeners.add(f); window.addEventListener("storage", f);
  return () => { listeners.delete(f); window.removeEventListener("storage", f); };
}
export const useCart = () => useSyncExternalStore(subscribe, read, () => EMPTY);
export const cart = {
  add(id: string, qty = 1) {
    const now = read(), at = now.find((l) => l.id === id);
    write(at ? now.map((l) => (l === at ? { id, qty: Math.min(9999, l.qty + qty) } : l)) : [...now, { id, qty }]);
  },
  set(id: string, qty: number) { write(qty > 0 ? read().map((l) => (l.id === id ? { id, qty: Math.min(9999, qty) } : l)) : read().filter((l) => l.id !== id)); },
  clear() { write(EMPTY); },
};
