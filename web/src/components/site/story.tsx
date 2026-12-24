"use client";
import { useEffect, useRef, useState } from "react";
import { SCENES, type SceneName } from "./scene-map";
import Link from "next/link";
import { Glyph, GLYPH } from "./parts";

export interface Chapter { scene: SceneName; label: string; title: string; body: string; link?: { href: string; label: string } }

/** Scroll-driven story: the chapters scroll past a pinned motion stage, and each chapter that reaches the middle of the
 *  screen plays its own scene there. A rail fills with the reader's progress. On small screens the stage pins to the top
 *  and the text scrolls beneath it. With reduced motion every scene shows its final frame. */
export function ScrollStory({ chapters }: { chapters: Chapter[] }) {
  const [active, setActive] = useState(0);
  const [on, setOn] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const steps = [...el.querySelectorAll<HTMLElement>("[data-chapter]")];
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.chapter));
    }, { rootMargin: "-50% 0px -40% 0px" });
    steps.forEach((s) => io.observe(s));
    const seen = new IntersectionObserver(([e]) => setOn(e.isIntersecting && !document.hidden));
    seen.observe(el);

    let raf = 0;
    const progress = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (innerHeight * 0.55 - r.top) / r.height));
      if (fill.current) fill.current.style.transform = `scaleY(${p})`;
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(progress); };
    progress();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => { io.disconnect(); seen.disconnect(); removeEventListener("scroll", onScroll); removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
  }, []);

  return (
    <div ref={root} className="relative grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      {/* Stage: pinned to the top on phones, beside the text on wide screens */}
      <div className="sticky top-[4.5rem] z-10 -mx-5 bg-ink px-5 pb-4 pt-3 lg:order-2 lg:top-[calc(4.5rem+max(1.5rem,(100dvh-4.5rem-36rem)/2))] lg:mx-0 lg:h-[min(36rem,calc(100dvh-7.5rem))] lg:self-start lg:bg-transparent lg:p-0">
        <div className={`reel-stage story-stage relative h-[13.5rem] overflow-hidden rounded-2xl bg-[#03282a] ring-1 ring-white/10 sm:h-[18rem] lg:h-full ${on ? "" : "reel-paused"}`}
>
          <div aria-hidden="true" className="reel-grid pointer-events-none absolute inset-0" />
          {chapters.map((c, i) => {
            const Scene = SCENES[c.scene];
            return (
              <div key={i} className={`reel-scene absolute inset-0 ${i === active ? "reel-on" : ""}`}>
                <div aria-hidden="true" className="r-glow pointer-events-none absolute left-1/2 top-1/2 size-[60rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(0_152_155/0.32),transparent)]" />
                <div className="r-cam absolute left-1/2 top-1/2" style={{ width: "calc(var(--u) * 1000)", height: "calc(var(--u) * 460)", translate: "-50% -50%" }}><Scene /></div>
              </div>
            );
          })}
          <p className="absolute left-4 top-3 z-50 rounded-full bg-ink px-3 py-1 text-sm font-medium text-fog" aria-hidden="true">{chapters[active]?.label}</p>
        </div>
      </div>

      {/* Chapters, with the progress rail */}
      <div className="relative lg:order-1">
        <span aria-hidden="true" className="absolute bottom-0 left-[0.6rem] top-0 w-px bg-white/15">
          <span ref={fill} className="absolute inset-0 origin-top bg-brand-hi" style={{ transform: "scaleY(0)" }} />
        </span>
        <ol>
          {chapters.map((c, i) => (
            <li key={i} data-chapter={i} className="relative flex min-h-[56vh] flex-col justify-center py-10 pl-12 lg:min-h-[64vh]">
              <span aria-hidden="true" className={`absolute left-0 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-full ring-1 transition-colors duration-500 ${i <= active ? "bg-brand-hi ring-brand-hi" : "bg-ink ring-white/30"}`}>
                <span className={`size-1.5 rounded-full transition-colors duration-500 ${i <= active ? "bg-ink" : "bg-white/40"}`} />
              </span>
              <div className={`transition-opacity duration-500 ${i === active ? "opacity-100" : "lg:opacity-40"}`}>
                <p className="text-[0.95rem] font-medium text-brand-hi">{c.label}</p>
                <h3 className="mt-3 max-w-[18ch] text-[1.75rem] font-semibold leading-[1.12] tracking-[-0.015em] md:text-[2.2rem]">{c.title}</h3>
                <p className="mt-4 max-w-[44ch] text-lg leading-relaxed text-fog/80">{c.body}</p>
                {c.link && <Link href={c.link.href} className="group mt-5 inline-flex min-h-11 items-center gap-2 font-semibold text-brand-hi">{c.link.label}<Glyph d={GLYPH.right} className="size-4 transition-transform group-hover:translate-x-1" /></Link>}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
