"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Container, Glyph, GLYPH, RisingPhone, RisingScreen } from "./parts";

export interface Slide { title: string; body: string; img: string; alt: string; tone: string; screen?: { width: number; height: number } }

/** Horizontal, snap-scrolling feature cards. The first card lines up with the page column; the rest bleed off the right edge. */
export function Carousel({ slides, children }: { slides: Slide[]; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const el = track.current;
    const cards = el?.querySelectorAll<HTMLElement>("[data-slide]");
    if (!el || !cards?.length) return;
    const first = cards[0], last = cards[cards.length - 1];
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.target === first) setAtStart(e.intersectionRatio > 0.9);
        if (e.target === last) setAtEnd(e.intersectionRatio > 0.9);
      }
    }, { root: el, threshold: [0, 0.9, 1] });
    io.observe(first);
    io.observe(last);
    return () => io.disconnect();
  }, []);

  const step = (dir: 1 | -1) => {
    const el = track.current;
    const card = el?.querySelector<HTMLElement>("[data-slide]");
    if (!el || !card) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * (card.offsetWidth + 24), behavior: reduce ? "auto" : "smooth" });
  };
  const arrow = "grid size-12 place-items-center rounded-full border border-ink/20 bg-paper text-ink transition-[border-color,opacity,transform] duration-200 hover:border-ink/60 active:scale-95 disabled:pointer-events-none disabled:opacity-35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

  return (
    <>
      <Container className="flex items-end justify-between gap-8">
        <div>{children}</div>
        <div className="hidden shrink-0 gap-3 md:flex">
          <button type="button" className={arrow} onClick={() => step(-1)} disabled={atStart} aria-label="Previous"><Glyph d={GLYPH.left} /></button>
          <button type="button" className={arrow} onClick={() => step(1)} disabled={atEnd} aria-label="Next"><Glyph d={GLYPH.right} /></button>
        </div>
      </Container>
      <div ref={track} className="no-scrollbar mt-12 flex snap-x snap-mandatory gap-6 overflow-x-auto pb-2 [padding-inline:var(--gutter)] [scroll-padding-inline:var(--gutter)]" aria-label="What DELVE does" role="region" tabIndex={0}>
        {slides.map((s) => (
          <article key={s.title} data-slide className={`grid w-[min(82vw,58rem)] shrink-0 snap-start overflow-hidden rounded-2xl text-white md:h-[30rem] ${s.screen ? "md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]" : "md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"} ${s.tone}`}>
            <div className="p-7 md:p-10 md:pr-2">
              <h3 className="text-2xl font-semibold leading-tight tracking-[-0.015em] md:text-[2rem]">{s.title}</h3>
              <p className="mt-3 max-w-[34ch] text-base leading-relaxed text-white/75 md:text-lg">{s.body}</p>
            </div>
            {s.screen
              ? <RisingScreen src={s.img} alt={s.alt} width={s.screen.width} height={s.screen.height} className="h-[19rem] md:h-full" />
              : <RisingPhone src={s.img} alt={s.alt} className="h-[19rem] md:h-full" />}
          </article>
        ))}
      </div>
    </>
  );
}
