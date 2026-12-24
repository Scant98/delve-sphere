"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { House } from "./house-scene";

export interface Chapter { id: string; name: string; title: string; text: string; products: { id: string; name: string; what: string; picture: { url: string; width: number; height: number } | null }[]; links: { href: string; label: string }[] }
const still = (i: number) => `/delve/tour/${i}.webp`;

/** The camera rests while a chapter's text is on screen and travels in between. */
const rest = (x: number) => { const i = Math.floor(x), f = Math.min(1, Math.max(0, (x - i - 0.2) / 0.6)); return i + f * f * (3 - 2 * f); };

export function HouseTour({ chapters }: { chapters: Chapter[] }) {
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), labels = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0), [live, setLive] = useState(false), [names, setNames] = useState<{ text: string; below?: boolean }[]>([]);
  useEffect(() => {
    const el = root.current!, cards = [...el.querySelectorAll<HTMLElement>("[data-chapter]")];
    let house: House | undefined, gone = false, centres: number[] = [], seen = true;
    const measure = () => { const top = el.getBoundingClientRect().top + scrollY; centres = cards.map((c) => { const r = c.getBoundingClientRect(); return r.top + scrollY - top + r.height / 2; }); };
    const position = () => {
      const y = innerHeight / 2 - el.getBoundingClientRect().top;
      if (y <= centres[0]) return 0;
      const i = centres.findLastIndex((c) => y >= c);
      return i >= centres.length - 1 ? centres.length - 1 : i + (y - centres[i]) / (centres[i + 1] - centres[i]);
    };
    const follow = () => { const x = position(); setActive(Math.round(x)); house?.goTo(rest(x)); };
    const again = () => { measure(); follow(); };
    const awake = () => { if (seen && !document.hidden) house?.start(); else house?.stop(); };
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; awake(); }, { rootMargin: "80px" });
    again(); watch.observe(el);
    addEventListener("scroll", follow, { passive: true }); addEventListener("resize", again); document.addEventListener("visibilitychange", awake);
    // Still pictures of each room stay in place of the 3D for reduced motion, data saver and browsers without WebGL.
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!calm) void import("./house-scene").then(async ({ createHouse, loadKit, LABELS }) => {
      const kit = await loadKit();   // the still pictures stay until everything has arrived
      if (gone) return;
      const tags = labels.current!;
      let shownYet = false;
      house = createHouse(canvas.current!, kit, (spots) => {
        spots.forEach((s, i) => { const tag = tags.children[i] as HTMLElement | undefined; if (tag) { tag.style.opacity = String(s.shown); tag.style.transform = `translate(${s.x}px, ${s.y}px)`; tag.toggleAttribute("data-end", s.end); } });
        if (!shownYet) { shownYet = true; setLive(true); }
      });
      setNames(LABELS);
      house.goTo(rest(position()), true); awake();
    }).catch((e) => console.warn("3D tour not available:", (e as Error).message));
    return () => { gone = true; watch.disconnect(); removeEventListener("scroll", follow); removeEventListener("resize", again); document.removeEventListener("visibilitychange", awake); house?.dispose(); };
  }, []);
  const [first, ...rooms] = chapters;
  return (
    <section ref={root} className="tour" aria-label="Walk through a connected house" data-live={live || undefined}>
      <div className="tour-stage" aria-hidden="true"><div className="tour-frame">
        {chapters.map((c, i) => <Image key={c.id} src={still(i)} alt="" fill sizes="100vw" preload={i === 0} loading={i === 0 ? undefined : "lazy"} className="tour-still" data-on={i === active || undefined} />)}
        <canvas ref={canvas} />
        <div ref={labels} className="tour-labels">{names.map((n, i) => <span key={i} data-below={n.below}><b>{n.text}</b></span>)}</div>
      </div></div>
      <div className="tour-track">
        <div className="tour-chapter tour-open" data-chapter id={first.id}>
          <div className="tour-hero">
            <h1>{first.title}</h1>
            <p>{first.text}</p>
            <div className="delve-actions">{first.links.map((l, i) => <Link key={l.href} href={l.href} className={i ? "delve-button delve-outline" : "delve-button"}>{l.label}</Link>)}</div>
            <a className="tour-hint" href={`#${rooms[0].id}`}>Scroll to walk inside <span aria-hidden="true">↓</span></a>
          </div>
        </div>
        {rooms.map((c) => (
          <div key={c.id} className="tour-chapter" data-chapter>
            <article className="tour-card" id={c.id}>
              <h2>{c.title}</h2>
              <p>{c.text}</p>
              {c.products.length > 0 && <ul>{c.products.map((p) => <li key={p.id}><Link href={`/hardware/p/${p.id}`}><span className="tour-photo">{p.picture && <Image src={p.picture.url} alt="" width={p.picture.width} height={p.picture.height} unoptimized />}</span><span><strong>{p.name}</strong>{p.what}</span></Link></li>)}</ul>}
              <div className="delve-actions">{c.links.map((l, i) => l.href.startsWith("http") ? <a key={l.href} href={l.href} target="_blank" rel="noopener" className={i ? "tour-more" : "delve-button"}>{l.label}</a> : <Link key={l.href} href={l.href} className={i ? "tour-more" : "delve-button"}>{l.label}</Link>)}</div>
            </article>
          </div>
        ))}
      </div>
      <nav className="tour-nav" aria-label="Rooms">{chapters.map((c, i) => <a key={c.id} href={`#${c.id}`} aria-current={i === active ? "true" : undefined}>{c.name}</a>)}</nav>
    </section>
  );
}
