"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { btn, DEMO_HREF } from "./parts";
import { SceneKitchen, SceneOffline, ScenePay, SceneSystem } from "./scenes";

/* Home page hero: a reel of motion-graphics scenes (scenes.tsx) in the manner of a product film, with a copy band and a pager
   that counts down each slide. Animations restart each time a scene becomes active. */

const DUR = 8000;
const u = (n: number) => `calc(var(--u) * ${n})`;
const d = (s: number) => ({ "--d": `${s}s` }) as CSSProperties;

/* ---------- slides ---------- */

interface Slide { title: string; body: string; cta: ReactNode; scene: ReactNode; glow: string }
const SLIDES: Slide[] = [
  {
    title: "Your whole business in one system",
    body: "Orders, kitchen, payments and books, live on every phone and laptop. Keeps selling when the internet drops.",
    cta: <><a href={DEMO_HREF} className={btn.brand}>Book a demo</a><a href="#platform" className={btn.ghostLight}>See how it works</a></>,
    scene: <SceneSystem />, glow: "rgb(0 152 155 / 0.38)",
  },
  {
    title: "From the table to the kitchen in one tap",
    body: "Waiters send the order from their phone. The kitchen board beeps and shows the ticket straight away.",
    cta: <a href="#platform" className={btn.brand}>See the platform</a>,
    scene: <SceneKitchen />, glow: "rgb(25 181 184 / 0.32)",
  },
  {
    title: "Takes every way your customers pay",
    body: "Cash, M-Pesa, Tigo Pesa, Airtel Money, HaloPesa and card. Split one bill across several.",
    cta: <a href="#payments" className={btn.brand}>See payments</a>,
    scene: <ScenePay />, glow: "rgb(0 119 122 / 0.45)",
  },
  {
    title: "Keeps selling when the internet drops",
    body: "Orders and payments are saved on the phone first, then sync by themselves when the network comes back.",
    cta: <a href="#why" className={btn.brand}>Why owners choose DELVE</a>,
    scene: <SceneOffline />, glow: "rgb(217 164 65 / 0.20)",
  },
];

const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (fn: () => void) => { const m = matchMedia(REDUCED); m.addEventListener("change", fn); return () => m.removeEventListener("change", fn); };

export function HeroReel() {
  const [active, setActive] = useState(0);
  // Reduced motion: no autoplay (the scenes show their final frame) unless the viewer presses play; the pager still works.
  const reduced = useSyncExternalStore(subscribeReduced, () => matchMedia(REDUCED).matches, () => false);
  const [choice, setChoice] = useState<boolean | null>(null);   // the viewer's own pause (true) / play (false)
  const userPaused = choice ?? reduced;
  const [focused, setFocused] = useState(false);    // keyboard focus inside (a mouse click on the pager does not count)
  const [away, setAway] = useState(false);          // scrolled off screen, or the tab is in the background
  const [secs, setSecs] = useState(DUR / 1000);
  const ring = useRef<SVGCircleElement>(null);
  const root = useRef<HTMLElement>(null);
  const elapsed = useRef(0);
  const paused = userPaused || focused || away;

  // Hold while off screen or in a background tab.
  useEffect(() => {
    let off = false, hidden = document.hidden;
    const sync = () => setAway(off || hidden);
    const io = new IntersectionObserver(([e]) => { off = !e.isIntersecting; sync(); }, { threshold: 0.2 });
    if (root.current) io.observe(root.current);
    const vis = () => { hidden = document.hidden; sync(); };
    document.addEventListener("visibilitychange", vis);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", vis); };
  }, []);

  // Slide clock: drives the countdown ring and advances the reel.
  useEffect(() => {
    if (paused) return;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      elapsed.current += now - last; last = now;
      const p = Math.min(1, elapsed.current / DUR);
      ring.current?.style.setProperty("stroke-dashoffset", String(1 - p));
      setSecs(Math.max(1, Math.ceil((DUR - elapsed.current) / 1000)));
      if (p >= 1) { elapsed.current = 0; setActive((a) => (a + 1) % SLIDES.length); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [paused, active]);

  const go = (i: number) => { elapsed.current = 0; ring.current?.style.setProperty("stroke-dashoffset", "1"); setSecs(DUR / 1000); setActive(i); };

  return (
    <section ref={root} aria-roledescription="carousel" aria-label="DELVE at a glance" className={`relative isolate bg-ink text-white ${paused ? "reel-paused" : ""}`}
      onFocus={(e) => setFocused(e.target.matches(":focus-visible"))} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setFocused(false); }}>

      {/* Stage */}
      <div className="reel-stage relative h-[20.5rem] overflow-hidden sm:h-[27rem] lg:h-[min(36rem,60vh)] lg:min-h-[28rem]">
        <div aria-hidden="true" className="reel-grid pointer-events-none absolute inset-0" />
        {SLIDES.map((s, i) => (
          <div key={i} aria-hidden={i !== active} className={`reel-scene absolute inset-0 ${i === active ? "reel-on" : ""}`}>
            <div aria-hidden="true" className="r-glow pointer-events-none absolute left-1/2 top-1/2 size-[70rem] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: `radial-gradient(closest-side, ${s.glow}, transparent)` }} />
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-ink" />
            <div className="r-cam absolute left-1/2 top-[44%] sm:top-1/2" style={{ width: u(1000), height: u(460), translate: "-50% -50%" }}>{s.scene}</div>
          </div>
        ))}

        {/* Pager: dots, with a countdown ring on the current slide */}
        <div style={{ right: "max(0.75rem, calc((100% - 76rem) / 2 + 1.25rem))" }} className="absolute top-1/2 z-50 flex -translate-y-1/2 flex-col items-center gap-1.5 max-sm:top-auto max-sm:bottom-3 max-sm:translate-y-0 max-sm:flex-row" role="group" aria-label="Choose a slide">
          {SLIDES.map((s, i) => (
            <button key={i} type="button" onClick={() => go(i)} aria-label={`Slide ${i + 1} of ${SLIDES.length}: ${s.title}`} aria-current={i === active ? "true" : undefined}
              className="grid size-9 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-white">
              {i === active ? (
                <span className="relative grid size-8 place-items-center rounded-full bg-ink/40 text-[0.7rem] font-semibold tabular-nums backdrop-blur-sm">
                  <svg viewBox="0 0 32 32" className="absolute inset-0 -rotate-90" aria-hidden="true">
                    <circle cx="16" cy="16" r="14.5" fill="none" stroke="rgb(255 255 255 / 0.25)" strokeWidth="1.5" />
                    <circle ref={ring} cx="16" cy="16" r="14.5" fill="none" stroke="white" strokeWidth="1.5" pathLength={1} strokeDasharray="1" strokeDashoffset="1" strokeLinecap="round" />
                  </svg>
                  <span aria-hidden="true">{paused ? "" : secs}</span>
                </span>
              ) : <span className="size-1.5 rounded-full bg-white/60" />}
            </button>
          ))}
          <button type="button" onClick={() => setChoice(!userPaused)} aria-label={userPaused ? "Play slideshow" : "Pause slideshow"}
            className="mt-1 grid size-9 place-items-center rounded-full text-white/80 hover:text-white focus-visible:outline-2 focus-visible:outline-white max-sm:ml-1 max-sm:mt-0">
            <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true">{userPaused ? <path d="M8 5.5v13l10.5-6.5z" /> : <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />}</svg>
          </button>
        </div>
      </div>

      {/* Copy band: every slide's text shares one grid cell, so the band never changes height */}
      <div className="relative overflow-hidden">
        {SLIDES.map((s, i) => (
          <div key={i} aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/4 h-80 w-[60rem] rounded-full blur-3xl transition-opacity duration-700" style={{ background: s.glow, opacity: i === active ? 0.55 : 0 }} />
        ))}
        <div className="relative mx-auto grid w-full max-w-[76rem] px-5 pb-14 pt-6 md:pb-16 md:pt-8">
          {SLIDES.map((s, i) => {
            const H = i === 0 ? "h1" : "h2";
            const on = i === active;
            return (
              <div key={i} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${SLIDES.length}`} inert={!on}
                className={`reel-copy col-start-1 row-start-1 grid gap-6 transition-opacity duration-500 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 ${on ? "reel-on opacity-100" : "opacity-0"}`}>
                <H className="r-copy max-w-[14em] text-[2.3rem] font-semibold leading-[1.04] tracking-[-0.025em] sm:text-5xl lg:text-[3.4rem]">{s.title}</H>
                <div className="r-copy lg:pt-2" style={d(0.08)}>
                  <p className="max-w-[44ch] text-lg leading-relaxed text-fog/85">{s.body}</p>
                  <div className="mt-7 flex flex-wrap gap-3">{s.cta}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
