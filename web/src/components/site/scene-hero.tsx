"use client";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { SceneBooks, SceneCounter, SceneKitchen, SceneKitchenBoard, SceneLive, SceneOffline, ScenePay, ScenePeople, SceneRoles, SceneShop, SceneStock, SceneSystem } from "./scenes";

/** Scenes by name, so server pages can choose one without importing client code into their own module graph. */
const SCENES = {
  system: SceneSystem, kitchen: SceneKitchen, pay: ScenePay, offline: SceneOffline, books: SceneBooks, stock: SceneStock,
  people: ScenePeople, live: SceneLive, kitchenBoard: SceneKitchenBoard, counter: SceneCounter, shop: SceneShop, roles: SceneRoles,
};
export type SceneName = keyof typeof SCENES;

const LOOP = 9000;
const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (fn: () => void) => { const m = matchMedia(REDUCED); m.addEventListener("change", fn); return () => m.removeEventListener("change", fn); };

/** A page hero in the style of the home reel: one motion scene that replays every few seconds, over a copy band.
 *  Replays only while on screen and in a visible tab; with reduced motion the scene holds its final frame. */
export function SceneHero({ scene, eyebrow, title, body, children }: { scene: SceneName; eyebrow?: { label: string; href?: string }; title: string; body: string; children?: ReactNode }) {
  const Scene = SCENES[scene];
  const reduced = useSyncExternalStore(subscribeReduced, () => matchMedia(REDUCED).matches, () => false);
  const [take, setTake] = useState(0);
  const [on, setOn] = useState(true);
  const root = useRef<HTMLElement>(null);

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting && !document.hidden), { threshold: 0.25 });
    if (root.current) io.observe(root.current);
    return () => io.disconnect();
  }, []);

  // Each replay drops the active class for one frame so every animation restarts from the top.
  const [live, setLive] = useState(true);
  useEffect(() => {
    if (reduced || !on) return;
    const t = setTimeout(() => { setLive(false); requestAnimationFrame(() => requestAnimationFrame(() => { setLive(true); setTake((n) => n + 1); })); }, LOOP);
    return () => clearTimeout(t);
  }, [take, on, reduced]);

  return (
    <section ref={root} className={`relative isolate bg-ink text-white ${on ? "" : "reel-paused"}`}>
      <div className="reel-stage relative h-[20.5rem] overflow-hidden sm:h-[26rem] lg:h-[min(34rem,56vh)] lg:min-h-[27rem]">
        <div aria-hidden="true" className="reel-grid pointer-events-none absolute inset-0" />
        <div className={`reel-scene absolute inset-0 ${live ? "reel-on" : ""}`}>
          <div aria-hidden="true" className="r-glow pointer-events-none absolute left-1/2 top-1/2 size-[70rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(0_152_155/0.38),transparent)]" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-ink" />
          <div className="r-cam absolute left-1/2 top-[44%] sm:top-1/2" style={{ width: "calc(var(--u) * 1000)", height: "calc(var(--u) * 460)", translate: "-50% -50%" }}><Scene /></div>
        </div>
      </div>
      <div className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/4 h-80 w-[60rem] rounded-full bg-[rgb(0_152_155/0.38)] opacity-50 blur-3xl" />
        <div className="reel-copy reel-on relative mx-auto grid w-full max-w-[76rem] gap-6 px-5 pb-14 pt-6 md:pb-16 md:pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16">
          <div className="r-copy">
            {eyebrow && (eyebrow.href
              ? <Link href={eyebrow.href} className="text-[0.95rem] font-medium text-brand-hi hover:text-white">{eyebrow.label}</Link>
              : <p className="text-[0.95rem] font-medium text-brand-hi">{eyebrow.label}</p>)}
            <h1 className="mt-2 max-w-[14em] text-[2.3rem] font-semibold leading-[1.04] tracking-[-0.025em] sm:text-5xl lg:text-[3.4rem]">{title}</h1>
          </div>
          <div className="r-copy lg:pt-8" style={{ "--d": "0.08s" } as CSSProperties}>
            <p className="max-w-[46ch] text-lg leading-relaxed text-fog/85">{body}</p>
            {children && <div className="mt-7 flex flex-wrap gap-3">{children}</div>}
          </div>
        </div>
      </div>
    </section>
  );
}
