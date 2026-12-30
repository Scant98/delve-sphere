"use client";
import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Restaurant } from "./restaurant-scene";
import phoneLabels from "./phone-labels.json";
import type { Walk } from "./phone-walk";
import { Loader } from "./loader";

export interface Chapter { id: string; name: string; title: string; text: string; products: { id: string; name: string; what: string; picture: { url: string; width: number; height: number } | null }[]; links: { href: string; label: string }[] }
const PHONE_LABELS: { chapter: number; text: string; below?: boolean; x: number; y: number }[] = phoneLabels;
const UPRIGHT = "(max-width: 899px) and (orientation: portrait)";
/** Each room as a picture: an upright one for phones, a wide one for everything else. */
function Still({ i, wanted, shown, onReady }: { i: number; wanted: boolean; shown: boolean; onReady: (i: number) => void }) {
  const picture = useRef<HTMLImageElement>(null), [loaded, setLoaded] = useState(false);
  useEffect(() => { if (wanted && (loaded || picture.current?.naturalWidth)) onReady(i); }, [i, wanted, loaded, onReady]);
  // The pictures fill the height, so on a tall phone they are wider than the screen. Some rooms have product screens to read.
  const detail = i > 2 && i < 6, shared = { alt: "", quality: detail ? 90 : 75, loading: "eager" as const, fetchPriority: i ? "low" as const : "high" as const };
  const { props: { srcSet: upright, sizes } } = getImageProps({ ...shared, sizes: detail ? "max(100vw, 54vh)" : "100vw", src: `/delve/tour/phone/${i}.webp`, width: detail ? 1620 : 1080, height: detail ? 3000 : 2000 });
  const { props } = getImageProps({ ...shared, sizes: "100vw", src: `/delve/tour/${i}.webp`, width: detail ? 2400 : 1600, height: detail ? 1500 : 1000 });
  return <picture><source media={UPRIGHT} srcSet={upright} sizes={sizes} /><img {...props} ref={picture} onLoad={() => setLoaded(true)} alt="" className="tour-still" data-on={shown || undefined} /></picture>;
}

/** Opening before everything is here is better than a visitor leaving: the still pictures then stand in, as they do without 3D. */
const PATIENCE = 25_000, SHORTEST = 1100;

/** The camera rests while a chapter's text is on screen and travels in between. */
const rest = (x: number) => { const i = Math.floor(x), f = Math.min(1, Math.max(0, (x - i - 0.2) / 0.6)); return i + f * f * (3 - 2 * f); };

export function RestaurantTour({ chapters }: { chapters: Chapter[] }) {
  const root = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), labels = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0), [live, setLive] = useState(false), [walking, setWalking] = useState(false), [shown, setShown] = useState(0), [names, setNames] = useState<{ text: string; below?: boolean }[]>([]);
  const [progress, setProgress] = useState(0), [door, setDoor] = useState<"shut" | "open" | "gone">("shut"), openNow = useRef(() => {});
  useEffect(() => {
    const began = performance.now(), el = root.current!, cards = [...el.querySelectorAll<HTMLElement>("[data-chapter]")];
    let scene: Restaurant | Walk | undefined, onFoot = false, gone = false, waiting = true, centres: number[] = [], view = innerHeight, seen = true;
    const upright = matchMedia(UPRIGHT), pocket = matchMedia("(pointer: coarse), (max-width: 899px)").matches;
    const stage = el.querySelector<HTMLElement>(".tour-stage")!;
    // The stage keeps its height when a phone hides its address bar, so the walk does not jump then.
    const measure = () => { view = stage.offsetHeight; const top = el.getBoundingClientRect().top + scrollY; centres = cards.map((c) => { const r = c.getBoundingClientRect(); return r.top + scrollY - top + r.height / 2; }); };
    const position = () => {
      const y = view / 2 - el.getBoundingClientRect().top;
      if (y <= centres[0]) return 0;
      const i = centres.findLastIndex((c) => y >= c);
      return i >= centres.length - 1 ? centres.length - 1 : i + (y - centres[i]) / (centres[i + 1] - centres[i]);
    };
    const follow = () => { const x = position(); if (!onFoot) setActive(Math.round(x)); if (onFoot || !pocket) scene?.goTo(onFoot ? x : rest(x)); };
    const again = () => { measure(); follow(); };
    // The mark fills with what has really arrived, and creeps a little in between so it never looks stuck.
    let goal = 0.06;
    const reach = (part: number) => { goal = Math.max(goal, part); if (waiting) setProgress((p) => Math.max(p, part)); };
    const creep = setInterval(() => { if (waiting) setProgress((p) => Math.min(goal + 0.1, 0.97, p + 0.006)); }, 120);
    /** Opens the page: the mark completes, then the screen slides away. */
    const enter = () => {
      if (!waiting || gone) return;
      waiting = false; clearInterval(creep); clearTimeout(limit); setProgress(1);
      setTimeout(() => { if (gone) return; again(); setDoor("open"); awake(); }, 450);
    };
    const limit = setTimeout(enter, PATIENCE); openNow.current = enter;
    /** Everything is here. Quick visits still see the mark drawn rather than a flash. */
    const complete = async () => {
      const still = el.querySelector<HTMLImageElement>(".tour-still");
      if (still && !still.complete) await new Promise((r) => { still.addEventListener("load", r, { once: true }); still.addEventListener("error", r, { once: true }); });
      setTimeout(enter, Math.max(0, SHORTEST - (performance.now() - began)));
    };
    const awake = () => { if (!waiting && seen && !document.hidden && (!pocket || upright.matches)) scene?.start(); else scene?.stop(); };
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; awake(); }, { rootMargin: "80px" });
    /** A phone held sideways shows the wide stills; held upright it plays the walk. */
    const turn = () => { onFoot = upright.matches; if (onFoot) { measure(); scene?.goTo(position(), true); awake(); } else { scene?.stop(); follow(); } };
    again(); watch.observe(el);
    addEventListener("scroll", follow, { passive: true }); addEventListener("resize", again); document.addEventListener("visibilitychange", awake);
    // Still pictures of each room stay in place of the 3D for reduced motion, data saver and browsers without WebGL.
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    // Phones and tablets never run the 3D: it can use more memory than they give a page, and the browser then closes it.
    if (pocket) {
      if (calm) void complete();
      else void import("./phone-walk").then(async ({ createWalk }) => {
        const walk = await createWalk(canvas.current!, chapters.length, (moving, room) => { setWalking(moving); setActive(room); });
        if (gone) { walk.dispose(); return; }
        scene = walk;
        reach(0.4); turn(); upright.addEventListener("change", turn);
        if (onFoot) await walk.ready;
        void complete();
      }).catch(() => void complete());
    } else if (calm) void complete(); else void import("./restaurant-scene").then(async ({ createRestaurant, loadKit, LABELS }) => {
      reach(0.12);
      const kit = await loadKit((part) => reach(0.12 + part * 0.53));   // the still pictures stay until everything has arrived
      if (gone) return;
      const tags = labels.current!;
      const made = scene = createRestaurant(canvas.current!, kit, (spots) => {
        spots.forEach((s, i) => { const tag = tags.children[i] as HTMLElement | undefined; if (tag) { tag.style.opacity = String(s.shown); tag.style.transform = `translate(${s.x}px, ${s.y}px)`; tag.toggleAttribute("data-end", s.end); } });
      }, () => setLive(false));
      setNames(LABELS); reach(0.7);
      await made.prepare(() => rest(position()), (part) => reach(0.7 + part * 0.3));
      if (gone) return;
      made.goTo(rest(position()), true); setLive(true); awake(); void complete();
    }).catch((e) => { console.warn("3D tour not available:", (e as Error).message); void complete(); });
    return () => { gone = true; clearInterval(creep); clearTimeout(limit); watch.disconnect(); removeEventListener("scroll", follow); removeEventListener("resize", again); document.removeEventListener("visibilitychange", awake); upright.removeEventListener("change", turn); scene?.dispose(); };
  }, [chapters.length]);
  const [first, ...rooms] = chapters;
  return (
    <section ref={root} className="tour" aria-label="Walk through a connected restaurant" data-live={live || undefined} data-walking={walking || undefined}>
      {door !== "gone" && <Loader progress={progress} open={door === "open"} onSkip={() => openNow.current()} onGone={() => setDoor("gone")} />}
      <div className="tour-stage" aria-hidden="true"><div className="tour-frame">
        {/* Only the rooms next to this one are kept, to save memory, and the one on screen until the next has loaded. */}
        {chapters.map((c, i) => (Math.abs(i - active) < 2 || i === shown) && <Still key={c.id} i={i} wanted={i === active} shown={i === shown} onReady={setShown} />)}
        <canvas ref={canvas} />
        <div className="tour-labels tour-phone-labels">{PHONE_LABELS.map((l) => <span key={l.text + l.chapter} data-below={l.below || l.y < 0.15 || undefined} data-end={l.x > 0.62 || undefined} data-on={l.chapter === active || undefined} style={{ "--x": l.x, "--y": l.y } as CSSProperties}><b>{l.text}</b></span>)}</div>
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
