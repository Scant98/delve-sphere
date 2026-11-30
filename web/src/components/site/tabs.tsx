"use client";
import { useRef, useState, type KeyboardEvent } from "react";
import { Glyph, GLYPH, RisingPhone } from "./parts";

export interface Reason { id: string; label: string; title: string; body: string; points: string[]; img: string; alt: string }

/** Pill tabs over a split panel: text on the left, the matching screen on the right. Arrow keys move between tabs. */
export function ReasonTabs({ reasons }: { reasons: Reason[] }) {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (e: KeyboardEvent) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (active + d + reasons.length) % reasons.length;
    setActive(n);
    tabs.current[n]?.focus();
  };

  return (
    <>
      <div role="tablist" aria-label="Why DELVE" onKeyDown={onKey} className="no-scrollbar -mx-5 mt-10 flex gap-3 overflow-x-auto px-5 pb-1">
        {reasons.map((r, n) => (
          <button key={r.id} ref={(el) => { tabs.current[n] = el; }} type="button" role="tab" id={`tab-${r.id}`} aria-selected={n === active} aria-controls={`panel-${r.id}`} tabIndex={n === active ? 0 : -1} onClick={() => setActive(n)}
            className={`h-11 shrink-0 whitespace-nowrap rounded-full px-5 text-[0.95rem] font-medium transition-[background-color,border-color,color] duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${n === active ? "bg-paper text-ink" : "border border-white/25 text-white/75 hover:border-white/60 hover:text-white"}`}>
            {r.label}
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
    </>
  );
}
