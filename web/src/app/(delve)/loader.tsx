"use client";
// The opening screen: the DELVE mark draws itself while the walk behind it loads, then a slanted edge like the one in the mark uncovers the page.
import { useEffect, useRef } from "react";

const BOX = "82 82 119 90";
const RIBBON = "M 117.3 168.37 C 114.19 160.52 111.38 153.95 109.04 147.22 C 108.48 145.6 108.96 143.21 109.77 141.58 C 118.23 124.32 126.92 107.19 135.36 89.93 C 136.93 86.71 138.84 85.37 142.45 85.6 C 147.76 85.93 153.12 85.45 158.42 85.87 C 181.9 87.73 198.23 105.01 198.1 127.61 C 197.97 149.69 181.29 166.9 158.07 168.41 C 149.93 168.94 141.71 168.49 132.18 168.49 C 135.27 162.28 137.88 156.65 140.9 151.26 C 141.46 150.25 143.67 149.81 145.15 149.74 C 149.64 149.51 154.17 149.81 158.66 149.51 C 170.52 148.71 179.53 138.94 179.53 127.13 C 179.53 115.29 170.49 105.83 158.67 104.63 C 152.06 103.95 148.04 105.34 144.94 112.16 C 136.49 130.75 126.99 148.86 117.3 168.37";
const FLAG = "M 84.83 86.03 L 121.93 86.03 C 114.7 98.77 107.95 110.65 100.06 124.54 C 94.65 110.85 89.93 98.92 84.83 86.03";

/** `progress` is 0 to 1. `onSkip` opens the page before everything has arrived; the offer appears after a few seconds. */
export function Loader({ progress, open, onSkip, onGone }: { progress: number; open: boolean; onSkip: () => void; onGone: () => void }) {
  const gone = useRef(onGone);
  useEffect(() => { gone.current = onGone; });
  // The page behind waits: no scrolling and no focus until it can be seen.
  useEffect(() => {
    if (open) return;
    const root = document.documentElement, behind = [...document.querySelectorAll<HTMLElement>(".delve-skip, .delve-header, .delve-footer, .tour-track, .tour-nav, #main-content > :not(.tour)")];
    root.style.overflow = "hidden"; root.style.scrollbarGutter = "stable"; for (const e of behind) e.inert = true;
    return () => { root.style.overflow = root.style.scrollbarGutter = ""; for (const e of behind) e.inert = false; };
  }, [open]);
  useEffect(() => { if (!open) return; const t = setTimeout(() => gone.current(), 1300); return () => clearTimeout(t); }, [open]);
  return (
    <div className="loader" data-open={open || undefined}>
      <noscript><style>{".loader { display: none }"}</style></noscript>
      <div className="loader-mark" role="progressbar" aria-label="Loading DELVE" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
        <svg viewBox={BOX} aria-hidden="true">
          <mask id="loader-ink" maskUnits="userSpaceOnUse" x="82" y="82" width="119" height="90"><path d="M116 175V148L140 101Q143.5 95 150 95H157A32 32 0 0 1 157 159H124" pathLength={1} fill="none" stroke="#fff" strokeWidth={28} strokeDasharray="1 1" strokeDashoffset={1 - progress} /></mask>
          <path className="loader-ghost" d={RIBBON} /><path className="loader-ribbon" d={RIBBON} mask="url(#loader-ink)" />
        </svg>
        <svg viewBox={BOX} aria-hidden="true" className="loader-flag"><path d={FLAG} fill="#fff" /></svg>
      </div>
      <button type="button" className="loader-skip" onClick={onSkip}>Open without waiting</button>
    </div>
  );
}
