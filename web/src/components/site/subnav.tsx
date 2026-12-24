"use client";
import { useEffect, useRef, useState } from "react";

/** Sticky in-page section menu under the site header; highlights the section being read. */
export function SubNav({ items }: { items: { id: string; label: string }[] }) {
  const [current, setCurrent] = useState(items[0]?.id);
  useEffect(() => {
    const els = items.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver((entries) => {
      const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (seen[0]) setCurrent(seen[0].target.id);
    }, { rootMargin: "-30% 0px -60% 0px" });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [items]);
  // Keep the current section visible in the bar on narrow screens.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const el = list.current, a = el?.querySelector<HTMLElement>("[aria-current]");
    if (el && a) el.scrollTo({ left: a.offsetLeft - (el.clientWidth - a.offsetWidth) / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [current]);
  return (
    <nav aria-label="On this page" className="sticky top-[4.5rem] z-30 border-b border-ink/10 bg-paper/90 backdrop-blur-md">
      <ul ref={list} className="no-scrollbar relative mx-auto flex max-w-[76rem] gap-1 overflow-x-auto px-5 py-2 text-[0.95rem]">
        {items.map((i) => (
          <li key={i.id} className="shrink-0">
            <a href={`#${i.id}`} aria-current={current === i.id ? "location" : undefined}
              className={`block rounded-full px-4 py-2 transition-colors ${current === i.id ? "bg-ink text-white" : "text-ink-soft hover:bg-band hover:text-ink"}`}>{i.label}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
