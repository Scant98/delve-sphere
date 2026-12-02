"use client";
import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export interface Step { title: string; body: string; img: string; alt: string; kind?: "phone" | "screen" }

const DUR = 6500;
const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (fn: () => void) => { const m = matchMedia(REDUCED); m.addEventListener("change", fn); return () => m.removeEventListener("change", fn); };

/** Numbered feature list (01–04) that advances on its own with a progress bar down the active item, and a picture that
 *  cross-fades to match. Clicking an item jumps to it. Holds while off screen; no autoplay with reduced motion. */
export function FeatureSteps({ steps, tone = "dark" }: { steps: Step[]; tone?: "dark" | "light" }) {
  const [active, setActive] = useState(0);
  const [visible, setVisible] = useState(false);
  const [held, setHeld] = useState(false);
  const reduced = useSyncExternalStore(subscribeReduced, () => matchMedia(REDUCED).matches, () => false);
  const root = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const running = visible && !held && !reduced;

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.35 });
    if (root.current) io.observe(root.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    if (!running) { el.style.transition = "none"; return; }
    el.style.transition = "none"; el.style.transform = "scaleY(0)";
    void el.offsetHeight;   // restart the fill from the top
    el.style.transition = `transform ${DUR}ms linear`; el.style.transform = "scaleY(1)";
    const t = setTimeout(() => setActive((a) => (a + 1) % steps.length), DUR);
    return () => clearTimeout(t);
  }, [active, running, steps.length]);

  const dark = tone === "dark";
  return (
    <div ref={root} className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16"
      onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)} onPointerLeave={() => setHeld(false)}>
      <div className={`relative order-2 aspect-[4/5] overflow-hidden sm:aspect-[5/4] rounded-2xl lg:order-1 ${dark ? "bg-reef" : "bg-band"}`}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_45%,rgb(0_152_155/0.35),transparent)]" />
        {steps.map((s, i) => (
          <div key={s.title} aria-hidden={i !== active} className={`absolute inset-0 flex items-center justify-center p-6 transition-[opacity,transform] duration-700 ease-out ${i === active ? "opacity-100" : "pointer-events-none scale-[0.97] opacity-0"}`}>
            {s.kind === "screen" ? (
              <div className="w-full max-w-[34rem] overflow-hidden rounded-xl bg-reef shadow-[0_2rem_4rem_-1.5rem_rgb(0_0_0/0.7)] ring-1 ring-white/10">
                <div className="flex h-6 items-center gap-1.5 bg-[#0d3335] px-3">{[0, 1, 2].map((k) => <span key={k} className="size-2 rounded-full bg-white/25" />)}</div>
                <Image src={s.img} alt={s.alt} width={1120} height={860} sizes="(min-width: 1024px) 34rem, 90vw" className="block h-auto w-full" />
              </div>
            ) : (
              <div className="h-[88%] rounded-[1.6rem] bg-ink p-1.5 shadow-[0_2rem_4rem_-1.5rem_rgb(0_0_0/0.7)] ring-1 ring-white/10" style={{ aspectRatio: "540 / 1212" }}>
                <Image src={s.img} alt={s.alt} width={540} height={1200} sizes="16rem" className="h-full w-full rounded-[1.25rem] object-cover" />
              </div>
            )}
          </div>
        ))}
      </div>
      <ol className="order-1 lg:order-2">
        {steps.map((s, i) => {
          const on = i === active;
          return (
            <li key={s.title} className={`relative border-l-2 ${dark ? "border-white/15" : "border-ink/12"}`}>
              {on && <span ref={bar} aria-hidden="true" className={`absolute -left-[2px] top-0 h-full w-[2px] origin-top ${dark ? "bg-brand-hi" : "bg-sea"}`} style={{ transform: running ? "scaleY(0)" : "scaleY(1)" }} />}
              <button type="button" onClick={() => setActive(i)} aria-expanded={on}
                className={`block w-full py-4 pl-6 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 ${dark ? "focus-visible:outline-white" : "focus-visible:outline-ink"}`}>
                <span className={`flex gap-3 text-xl font-semibold tracking-[-0.01em] transition-colors md:text-[1.35rem] ${on ? (dark ? "text-white" : "text-ink") : (dark ? "text-white/45 hover:text-white/75" : "text-ink/45 hover:text-ink/75")}`}>
                  <span className="tabular-nums">{String(i + 1).padStart(2, "0")}</span>{s.title}
                </span>
                <span className={`grid transition-[grid-template-rows,opacity] duration-500 ease-out ${on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
                  <span className="overflow-hidden">
                    <span className={`block max-w-[44ch] pt-2 leading-relaxed ${dark ? "text-fog/80" : "text-ink-soft"}`}>{s.body}</span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
