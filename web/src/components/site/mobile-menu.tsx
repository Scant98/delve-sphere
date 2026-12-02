"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { Glyph, GLYPH } from "./parts";

/** Small-screen menu: a <details> disclosure (works without JavaScript) that also closes on a link tap, outside tap or Escape. */
export function MobileMenu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("click", close); document.removeEventListener("keydown", close); };
  }, []);

  return (
    <details ref={ref} className="relative lg:hidden">
      <summary aria-label="Menu" className="grid size-10 cursor-pointer list-none place-items-center rounded-full border border-ink/25 text-ink [&::-webkit-details-marker]:hidden">
        <Glyph d={GLYPH.menu} />
      </summary>
      <nav aria-label="Mobile" onClick={(e) => { if ((e.target as HTMLElement).closest("a") && ref.current) ref.current.open = false; }}
        className="absolute right-0 top-13 max-h-[calc(100dvh-6rem)] w-72 overflow-y-auto rounded-2xl bg-paper p-2 shadow-[0_1.5rem_3rem_-1rem_rgb(0_24_26/0.35)] ring-1 ring-ink/10">
        {children}
      </nav>
    </details>
  );
}
