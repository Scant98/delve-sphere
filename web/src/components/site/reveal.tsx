"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** Fades `[data-reveal]` blocks up as they scroll into view. Only blocks below the fold are hidden first, so nothing on screen
 *  blinks; without JavaScript, or with reduced motion (globals.css), everything is simply shown. */
export function RevealOnScroll() {
  const path = usePathname();   // the site layout persists across pages: rescan after each navigation
  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>("[data-reveal]")].filter((el) => el.getBoundingClientRect().top > innerHeight);
    if (!els.length) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.remove("reveal-pending"); io.unobserve(e.target); }
    }, { rootMargin: "0px 0px -10% 0px" });
    for (const el of els) { el.classList.add("reveal-pending"); io.observe(el); }
    return () => { io.disconnect(); for (const el of els) el.classList.remove("reveal-pending"); };
  }, [path]);
  return null;
}
