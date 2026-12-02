"use client";
import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { btn, DEMO_HREF, GLYPH } from "./parts";

/* Home page hero: a motion-graphics reel in the manner of a product film. Each slide is a short scene built from real DELVE
   screenshots on a fixed 1000x460 design canvas. --u is one design pixel, so scenes scale with the stage (by height, cropping
   the sides on phones). Animations live in globals.css (`reel-*`), only run with no reduced-motion preference, and restart
   each time a scene becomes active. Without motion every scene simply shows its final frame. */

const DUR = 8000;

/** Design pixels -> CSS length. */
const u = (n: number) => `calc(var(--u) * ${n})`;
const at = (x: number, y: number, w?: number, extra: CSSProperties = {}): CSSProperties => ({ left: u(x), top: u(y), ...(w ? { width: u(w) } : {}), ...extra });
const d = (s: number, extra: Record<string, string | number> = {}) => ({ "--d": `${s}s`, ...extra }) as CSSProperties;

function Shot({ src, alt, x, y, w, rot = 0, delay = 0, priority = false, z = 10 }: { src: string; alt: string; x: number; y: number; w: number; rot?: number; delay?: number; priority?: boolean; z?: number }) {
  return (
    <div className="r-in r-float absolute" style={{ ...at(x, y, w), rotate: `${rot}deg`, zIndex: z, ...d(delay, { "--f": `${5 + (x % 3)}s` }) }}>
      <div className="bg-reef shadow-[0_2.5rem_4rem_-1.5rem_rgb(0_0_0/0.8)] ring-1 ring-white/10" style={{ padding: u(5), borderRadius: u(26) }}>
        <Image src={src} alt={alt} width={540} height={1200} priority={priority} sizes="(min-width: 1024px) 230px, 170px" className="h-auto w-full" style={{ borderRadius: u(21) }} />
      </div>
    </div>
  );
}

/** A floating UI chip (pill) that pops in. */
function Chip({ x, y, delay, tone = "glass", icon, children, className = "r-pop" }: { x: number; y: number; delay: number; tone?: "glass" | "brand" | "warn" | "paper"; icon?: ReactNode; children: ReactNode; className?: string }) {
  const tones = {
    glass: "bg-white/12 text-white ring-1 ring-white/20 backdrop-blur-md",
    brand: "bg-brand text-ink",
    warn: "bg-[#d9a441] text-ink",
    paper: "bg-card text-ink",
  };
  return (
    <div className={`${className} absolute z-30 flex items-center whitespace-nowrap rounded-full font-semibold shadow-[0_1rem_2rem_-0.75rem_rgb(0_0_0/0.6)] ${tones[tone]}`}
      style={{ ...at(x, y), gap: u(8), padding: `${u(9)} ${u(16)}`, fontSize: u(15), ...d(delay) }}>
      {icon}{children}
    </div>
  );
}

const ico = (path: string) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ width: u(18), height: u(18) }}><path d={path} /></svg>;
const BELL = "M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0";
const WIFI_OFF = "M2 2l20 20M8.5 16.5a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.3-1.6M2 8.8a15 15 0 0 1 4.3-2.6M22 8.8A15 15 0 0 0 11 5M12 20h.01";
const CLOUD = "M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 9.5a4.5 4.5 0 0 1-.5 8.5z";

/** A dot (or card) travelling dx design px to the right along an arc of height `arc` (0 = straight). */
function Flyer({ x, y, dx, arc = 0, t, delay, loop = false, children }: { x: number; y: number; dx: number; arc?: number; t: number; delay: number; loop?: boolean; children: ReactNode }) {
  return (
    <div className={`${loop ? "r-pulse" : "r-fly"} absolute z-40`} style={{ ...at(x, y), ...d(delay, { "--dx": u(dx), "--t": `${t}s` }) }}>
      <div style={{ "--arc": u(arc) } as CSSProperties}>{children}</div>
    </div>
  );
}
const Dot = () => <span className="block rounded-full bg-brand-hi shadow-[0_0_1rem_0.25rem_rgb(25_181_184/0.7)]" style={{ width: u(10), height: u(10), marginLeft: u(-5), marginTop: u(-5) }} />;

function Ripple({ x, y, delays }: { x: number; y: number; delays: number[] }) {
  return delays.map((s) => (
    <span key={s} aria-hidden="true" className="r-ring absolute z-0 rounded-full border-2 border-brand-hi" style={{ ...at(x - 90, y - 90, 180), height: u(180), ...d(s) }} />
  ));
}

function Line({ x1, y1, x2, y2, delay, flow = false }: { x1: number; y1: number; x2: number; y2: number; delay: number; flow?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 1000 460" className="absolute inset-0 z-0 size-full" preserveAspectRatio="none">
      <line x1={x1} y1={y1} x2={x2} y2={y2} pathLength={1} className={flow ? "r-draw r-dash" : "r-draw"} style={d(delay)} stroke="rgb(25 181 184 / 0.55)" strokeWidth={2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/* ---------- the four scenes ---------- */

function SceneSystem() {
  return (
    <>
      <Line x1={250} y1={250} x2={500} y2={250} delay={0.9} flow />
      <Line x1={500} y1={250} x2={750} y2={250} delay={1.1} flow />
      <Shot src="/site/waiter-floor-live.webp" alt="Waiter app floor plan with occupied tables and a ready order" x={150} y={70} w={160} rot={-6} delay={0.25} priority />
      <Shot src="/site/counter-cash-change.webp" alt="Counter taking cash and working out the change" x={410} y={40} w={180} delay={0} priority z={20} />
      <Shot src="/site/kitchen-new-ticket.webp" alt="Kitchen board with new tickets" x={690} y={70} w={160} rot={6} delay={0.45} priority />
      <Flyer x={310} y={250} dx={100} t={1.4} delay={1.6} loop><Dot /></Flyer>
      <Flyer x={590} y={250} dx={100} t={1.4} delay={2.1} loop><Dot /></Flyer>
      <Chip x={410} y={4} delay={1.2} icon={<span className="r-live block rounded-full bg-brand-hi" style={{ width: u(9), height: u(9) }} />}>Live on every screen</Chip>
      <Chip x={165} y={360} delay={1.7} tone="paper" icon={<span className="text-sea">{ico(GLYPH.check)}</span>}>T3 sent to kitchen</Chip>
      <Chip x={455} y={392} delay={2.2} tone="brand" icon={ico(GLYPH.check)}>Paid · change worked out</Chip>
      <Chip x={680} y={36} delay={2.7} tone="paper" icon={<span className="text-sea">{ico(BELL)}</span>}>New ticket</Chip>
    </>
  );
}

function SceneKitchen() {
  return (
    <>
      <Shot src="/site/waiter-cart.webp" alt="Waiter app with an order for table T3 ready to send to the kitchen" x={190} y={40} w={175} rot={-4} delay={0} />
      <Ripple x={722} y={230} delays={[2.9, 3.5, 4.1]} />
      <Shot src="/site/kitchen-new-ticket.webp" alt="Kitchen board showing the new ticket" x={635} y={40} w={175} rot={4} delay={0.2} />
      <Flyer x={290} y={190} dx={380} arc={120} t={1.5} delay={1.3}>
        <div className="rounded-2xl bg-card text-ink shadow-[0_1.5rem_3rem_-1rem_rgb(0_0_0/0.7)]" style={{ width: u(170), padding: `${u(12)} ${u(14)}`, marginLeft: u(-85), marginTop: u(-35), fontSize: u(14) }}>
          <p className="font-semibold" style={{ fontSize: u(16) }}>Table T3</p>
          <p className="text-ink-soft">2 dishes · 1 note</p>
        </div>
      </Flyer>
      <Chip x={170} y={380} delay={1.0} tone="paper" icon={<span className="text-sea">{ico(GLYPH.check)}</span>}>Sent to kitchen</Chip>
      <Chip x={600} y={380} delay={2.9} tone="brand" icon={ico(BELL)}>Beep · new ticket</Chip>
    </>
  );
}

const METHODS = [["Cash", 180, 95], ["M-Pesa", 160, 175], ["Tigo Pesa", 180, 255], ["Airtel Money", 640, 95], ["HaloPesa", 660, 175], ["Card", 640, 255]] as const;
function ScenePay() {
  return (
    <>
      <Shot src="/site/pay-mpesa-split.webp" alt="Pay sheet taking part of a bill by M-Pesa with its transaction reference" x={412} y={36} w={176} delay={0} z={20} />
      {METHODS.map(([m, x, y], i) => (
        <Chip key={m} x={x} y={y} delay={0.5 + i * 0.18} className={m === "Cash" || m === "M-Pesa" ? "r-pop r-hl" : "r-pop"}>{m}</Chip>
      ))}
      <Chip x={392} y={392} delay={2.7} tone="paper" icon={<span className="text-sea">{ico(GLYPH.check)}</span>}>Paid in full · M-Pesa + Cash</Chip>
    </>
  );
}

function SceneOffline() {
  return (
    <>
      <Line x1={420} y1={240} x2={690} y2={240} delay={0.6} />
      <Shot src="/site/offline-pending.webp" alt="Waiter app marked offline with an order waiting to sync" x={240} y={40} w={175} rot={-3} delay={0} z={20} />
      <div className="r-pop absolute z-10 flex flex-col items-center justify-center rounded-full bg-reef text-brand-hi ring-1 ring-white/15" style={{ ...at(690, 170, 140), height: u(140), gap: u(4), ...d(0.4) }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ width: u(44), height: u(44) }}><path d={CLOUD} /></svg>
        <span className="font-semibold text-white" style={{ fontSize: u(14) }}>Back office</span>
      </div>
      <Chip x={455} y={150} delay={0.9} tone="warn" icon={ico(WIFI_OFF)} className="r-blip">Offline · saved on the phone</Chip>
      <Chip x={470} y={150} delay={3.6} tone="brand" icon={ico(GLYPH.check)}>Back online · synced</Chip>
      <Flyer x={430} y={240} dx={250} t={1.1} delay={3.7} loop><Dot /></Flyer>
      <Flyer x={430} y={240} dx={250} t={1.1} delay={4.07} loop><Dot /></Flyer>
      <Flyer x={430} y={240} dx={250} t={1.1} delay={4.44} loop><Dot /></Flyer>
      <Chip x={680} y={330} delay={4.4} tone="paper" icon={<span className="text-sea">{ico(GLYPH.check)}</span>}>Nothing lost</Chip>
    </>
  );
}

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
    <section ref={root} aria-roledescription="carousel" aria-label="DELVE at a glance" className={`relative bg-ink text-white ${paused ? "reel-paused" : ""}`}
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
