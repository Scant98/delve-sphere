"use client";
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";

// ---------- alert sound (SPEC §9): Web Audio beep, mute persisted per device ----------
const SOUND_KEY = "delve_kitchen_sound";
const soundSubs = new Set<() => void>();
const readSound = () => { try { return localStorage.getItem(SOUND_KEY) !== "off"; } catch { return true; } };
const subscribeSound = (fn: () => void) => { soundSubs.add(fn); return () => { soundSubs.delete(fn); }; };
const writeSound = (on: boolean) => { try { localStorage.setItem(SOUND_KEY, on ? "on" : "off"); } catch { /* applies for this page only */ } soundSubs.forEach((f) => f()); };

function beep(ctx: AudioContext) {
  if (ctx.state !== "running") return;
  const t = ctx.currentTime, osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = "sine"; osc.frequency.setValueAtTime(880, t); osc.frequency.setValueAtTime(1175, t + 0.12);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t); osc.stop(t + 0.32);
}

/** Beeps when an item id enters `new` after the first loaded render. Browsers gate audio behind a user gesture, so the context is (re)started on the toggle and the first pointerdown. */
export function useNewTicketAlert(ready: boolean, newIds: string[]) {
  const sound = useSyncExternalStore(subscribeSound, readSound, () => true);
  const ctx = useRef<AudioContext | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const unlock = useCallback(() => {
    try {
      ctx.current ??= new AudioContext();
      if (ctx.current.state === "suspended") ctx.current.resume().catch(() => { /* not allowed yet */ });
    } catch { /* no Web Audio */ }
  }, []);
  useEffect(() => {
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, [unlock]);
  const key = newIds.join(",");
  useEffect(() => {
    if (!ready) return;
    const ids = key ? key.split(",") : [], prev = seen.current;
    if (prev && sound && ctx.current && ids.some((id) => !prev.has(id))) beep(ctx.current);
    seen.current = new Set(ids);
  }, [ready, key, sound]);
  return { sound, toggle: () => { unlock(); writeSound(!sound); } };
}
