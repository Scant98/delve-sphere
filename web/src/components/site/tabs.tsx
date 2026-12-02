"use client";
import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { Glyph, GLYPH, RisingPhone } from "./parts";

export interface Reason { id: string; label: string; title: string; body: string; points: string[]; img: string; alt: string }

const DUR = 7000;
const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (fn: () => void) => { const m = matchMedia(REDUCED); m.addEventListener("change", fn); return () => m.removeEventListener("change", fn); };

/** Pill tabs over a split panel: text on the left, the matching screen on the right. Arrow keys move between tabs.
 *  Advances on its own with a fill across the active pill, holding while off screen, under the pointer or keyboard focus. */
export function ReasonTabs({ reasons }: { reasons: Reason[] }) {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [held, setHeld] = useState(false);
  const reduced = useSyncExternalStore(subscribeReduced, () => matchMedia(REDUCED).matches, () => false);
  const running = visible && !held && !reduced;

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.3 });
    if (root.current) io.observe(root.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const el = fill.current;
    if (!el || !running) return;
    el.style.transition = "none"; el.style.transform = "scaleX(0)";
    void el.offsetWidth;
    el.style.transition = `transform ${DUR}ms linear`; el.style.transform = "scaleX(1)";
    const t = setTimeout(() => setActive((a) => (a + 1) % reasons.length), DUR);
    return () => { clearTimeout(t); el.style.transition = "none"; };
  }, [active, running, reasons.length]);

  const onKey = (e: KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (active + d + reasons.length) % reasons.length;
    setActive(n);
    tabs.current[n]?.focus();
  };

  return (
    <div ref={root} onPointerEnter={(e) => e.pointerType === "mouse" && setHeld(true)} onPointerLeave={() => setHeld(false)}
      onFocus={(e) => setHeld(e.target.matches(":focus-visible"))} onBlur={() => setHeld(false)}>
      <div role="tablist" aria-label="Why DELVE" onKeyDown={onKey} className="no-scrollbar -mx-5 mt-10 flex gap-3 overflow-x-auto px-5 pb-1">
        {reasons.map((r, n) => (
          <button key={r.id} ref={(el) => { tabs.current[n] = el; }} type="button" role="tab" id={`tab-${r.id}`} aria-selected={n === active} aria-controls={`panel-${r.id}`} tabIndex={n === active ? 0 : -1} onClick={() => setActive(n)}
            className={`relative h-11 shrink-0 overflow-hidden whitespace-nowrap rounded-full px-5 text-[0.95rem] font-medium transition-[background-color,border-color,color] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${n === active ? "bg-paper text-ink" : "border border-white/25 text-white/75 hover:border-white/60 hover:text-white"}`}>
            {r.label}
            {n === active && <span ref={fill} aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] origin-left bg-sea" style={{ transform: running ? "scaleX(0)" : "scaleX(1)" }} />}
          </button>
        ))}
      </div>
      {reasons.map((r, n) => (
        <div key={r.id} role="tabpanel" id={`panel-${r.id}`} aria-labelledby={`tab-${r.id}`} hidden={n !== active} tabIndex={0}
          className="tab-in mt-8 grid overflow-hidden rounded-2xl md:min-h-[32rem] md:grid-cols-2">
          <div className="bg-lagoon p-8 md:p-12">
            <h3 className="text-2xl font-semibold leading-tight tracking-[-0.015em] md:text-[2.1rem]">{r.title}</h3>
            <p className="mt-4 max-w-[42ch] text-lg leading-relaxed text-white/80">{r.body}</p>
            <ul className="mt-8 space-y-4">
              {r.points.map((p) => (
                <li key={p} className="flex gap-3 text-white/90">
                  <span className="mt-0.5 grid size-5 place-items-center rounded-full bg-white text-lagoon"><Glyph d={GLYPH.check} className="size-3.5" /></span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <RisingPhone src={r.img} alt={r.alt} className="h-[22rem] bg-reef md:h-auto" />
        </div>
      ))}
    </div>
  );
}
