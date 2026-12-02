"use client";
import { useEffect, useRef, useState } from "react";

/** Facts about the product (never invented business figures) that count up once when they scroll into view. */
export function Stats({ items }: { items: { value: number; label: string; body: string }[] }) {
  const root = useRef<HTMLUListElement>(null);
  const [t, setT] = useState(1);    // 0..1 progress; 1 = final numbers (server render, no JS, reduced motion)
  useEffect(() => {
    const el = root.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches || el.getBoundingClientRect().top < innerHeight) return;
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const step = (now: number) => { const p = Math.min(1, (now - start) / 1400); setT(1 - (1 - p) ** 3); if (p < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    }, { threshold: 0.4 });
    requestAnimationFrame(() => setT(0));
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  return (
    <ul ref={root} className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((s) => (
        <li key={s.label} className="border-t border-white/15 pt-6">
          <p className="text-6xl font-semibold tracking-[-0.03em] text-brand-hi tabular-nums md:text-7xl">{Math.round(s.value * t)}</p>
          <p className="mt-3 text-lg font-semibold">{s.label}</p>
          <p className="mt-1 leading-relaxed text-fog/70">{s.body}</p>
        </li>
      ))}
    </ul>
  );
}
