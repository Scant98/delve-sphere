"use client";
// Small shared pieces of the Delve look: the ring of Delve AI, the glass clock, figures that count up.
import "./delve.css";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { cx } from "./ui";

/** Delve AI's mark. It always turns; `go` = it is thinking. */
export const Ring = ({ size = 46, go, className }: { size?: number; go?: boolean; className?: string }) => <span aria-hidden="true" className={cx("dv-ring", go && "go", className)} style={{ "--size": `${size}px` } as CSSProperties} />;

const tick = (fn: () => void) => { const id = setInterval(fn, 1000); return () => clearInterval(id); };
const clock = () => new Date().toLocaleTimeString("en-GB", { timeZone: "Africa/Dar_es_Salaam", hour: "2-digit", minute: "2-digit" });
/** The time in Tanzania, on a drop of glass. */
export function GlassClock({ date, className }: { date: string; className?: string }) {
  const time = useSyncExternalStore(tick, clock, () => "");
  return time && <p className={cx("lg inline-flex items-baseline gap-2 rounded-full px-4 py-1.5", className)}><span className="tnum text-lg font-semibold">{time}</span><span className="text-sm">{date}</span></p>;
}

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Counts to its value the first time, then from the old value to the new one. Screen readers get the value only. */
export function Count({ value, format }: { value: number; format: (n: number) => string }) {
  const [now, setNow] = useState(value), from = useRef(0);
  useEffect(() => {
    const a = from.current, t0 = performance.now(); let id = 0;
    from.current = value;
    const step = (t: number) => { const p = calm() ? 1 : Math.min(1, (t - t0) / 800); setNow(Math.round(a + (value - a) * (1 - (1 - p) ** 4))); if (p < 1) id = requestAnimationFrame(step); };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <><span aria-hidden="true" className="tnum">{format(now)}</span><span className="sr-only">{format(value)}</span></>;
}
