"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";

/** A row of cards that runs off the right edge of the page, with arrow buttons on top of the normal swipe and scroll. */
export function Carousel({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [can, setCan] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setCan({ left: el.scrollLeft > 8, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 8 });
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const size = new ResizeObserver(measure); size.observe(el);
    return () => { el.removeEventListener("scroll", measure); size.disconnect(); };
  }, [children]);
  const go = (way: number) => ref.current?.scrollBy({ left: way * ref.current.clientWidth * 0.7, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  return (
    <div className="s-carousel" role="group" aria-label={label}>
      <div className="s-row" ref={ref}>{children}</div>
      {can.left && <button type="button" className="s-arrow s-arrow-left" aria-label="Previous" onClick={() => go(-1)}><Icon name="left" /></button>}
      {can.right && <button type="button" className="s-arrow s-arrow-right" aria-label="Next" onClick={() => go(1)}><Icon name="right" /></button>}
    </div>
  );
}

export function StockTabs({ tabs }: { tabs: { name: string; content: ReactNode }[] }) {
  const [on, setOn] = useState(0);
  return (
    <>
      <div className="s-wrap"><div className="s-tabs" role="group" aria-label="Show">{tabs.map((t, i) => <button key={t.name} type="button" aria-pressed={on === i} onClick={() => setOn(i)}>{t.name}</button>)}</div></div>
      <Carousel key={on} label={tabs[on].name}>{tabs[on].content}</Carousel>
    </>
  );
}
