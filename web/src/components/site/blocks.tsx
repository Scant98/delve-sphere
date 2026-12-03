import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { SiteLink } from "@/lib/site";
import { btn, Container, DEMO_HREF, Glyph, GLYPH } from "./parts";
import { Words } from "./words";

// Building blocks for the product and business pages (Verkada-style rhythm: split rows, a numbered list, a three-up strip,
// a demo banner, an FAQ and cards to the rest of the platform). Motion: [data-reveal] (reveal.tsx) and the .pic-in image lift.

export const delay = (ms: number) => ({ "--delay": `${ms}ms` }) as CSSProperties;
export const H2 = "text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-5xl";

export function Section({ id, tone = "paper", className = "", children }: { id?: string; tone?: "paper" | "band" | "ink" | "reef"; className?: string; children: ReactNode }) {
  const tones = { paper: "bg-paper", band: "bg-band", ink: "bg-ink text-white", reef: "bg-reef text-white" };
  return <section id={id} className={`scroll-mt-32 py-20 md:py-28 ${tones[tone]} ${className}`}><Container>{children}</Container></section>;
}

export function Heading({ eyebrow, title, body, center = false, light = false }: { eyebrow?: string; title: string; body?: string; center?: boolean; light?: boolean }) {
  return (
    <div data-reveal className={center ? "mx-auto max-w-[48rem] text-center" : ""}>
      {eyebrow && <p className={`text-lg font-medium ${light ? "text-brand-hi" : "text-sea"}`}>{eyebrow}</p>}
      <h2 className={`${H2} mt-2 ${center ? "" : "max-w-[24ch]"}`}><Words text={title} /></h2>
      {body && <p className={`mt-5 text-lg leading-relaxed ${center ? "mx-auto" : ""} max-w-[56ch] ${light ? "text-fog/80" : "text-ink-soft"}`}>{body}</p>}
    </div>
  );
}

/** A phone or a back-office window, lifting in as it scrolls into view. */
export function Picture({ img, alt, kind = "phone", tone = "lagoon" }: { img: string; alt: string; kind?: "phone" | "screen"; tone?: "lagoon" | "reef" | "band" }) {
  const bg = { lagoon: "bg-lagoon", reef: "bg-reef", band: "bg-band" }[tone];
  return (
    <div data-reveal className={`relative h-[22rem] overflow-clip rounded-2xl md:h-[30rem] ${bg}`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_55%_at_50%_70%,rgb(25_181_184/0.35),transparent)]" />
      {kind === "screen" ? (
        <div className="pic-in scroll-drift absolute inset-x-5 top-10 mx-auto max-w-[36rem] overflow-hidden rounded-t-xl bg-reef shadow-[0_-0.5rem_3rem_-1rem_rgb(0_24_26/0.6)] ring-1 ring-white/10 md:inset-x-10 md:top-14">
          <div className="flex h-6 items-center gap-1.5 bg-[#0d3335] px-3">{[0, 1, 2].map((k) => <span key={k} className="size-2 rounded-full bg-white/25" />)}</div>
          <Image src={img} alt={alt} width={1120} height={860} sizes="(min-width: 1024px) 36rem, 90vw" className="block h-auto w-full" />
        </div>
      ) : (
        <div className="pic-in scroll-drift absolute inset-x-0 top-10 mx-auto w-[15rem] rounded-t-[2rem] bg-reef p-1.5 pb-0 shadow-[0_-0.5rem_3rem_-1rem_rgb(0_24_26/0.6)] ring-1 ring-white/10 md:top-14 md:w-[17rem]">
          <Image src={img} alt={alt} width={540} height={1200} sizes="17rem" className="block h-auto w-full rounded-t-[1.6rem]" />
        </div>
      )}
    </div>
  );
}

export interface Row { title: string; body: string; points?: string[]; img: string; alt: string; kind?: "phone" | "screen"; link?: { href: string; label: string } }

/** Image and text side by side, alternating sides down the page. */
export function SplitRows({ rows, light = false }: { rows: Row[]; light?: boolean }) {
  return (
    <div className="space-y-16 md:space-y-24">
      {rows.map((r, i) => (
        <div key={r.title} className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
          <div className={i % 2 ? "md:order-2" : ""}><Picture img={r.img} alt={r.alt} kind={r.kind} tone={light ? "reef" : i % 2 ? "reef" : "lagoon"} /></div>
          <div data-reveal style={delay(80)}>
            <h3 className="max-w-[20ch] text-[1.75rem] font-semibold leading-[1.12] tracking-[-0.015em] md:text-[2.2rem]">{r.title}</h3>
            <p className={`mt-4 max-w-[46ch] text-lg leading-relaxed ${light ? "text-fog/80" : "text-ink-soft"}`}>{r.body}</p>
            {r.points && <Checklist items={r.points} light={light} />}
            {r.link && <Link href={r.link.href} className={`mt-7 inline-flex items-center gap-2 font-semibold ${light ? "text-brand-hi" : "text-sea"} group`}>{r.link.label}<Glyph d={GLYPH.right} className="size-4 transition-transform group-hover:translate-x-1" /></Link>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Checklist({ items, light = false }: { items: string[]; light?: boolean }) {
  return (
    <ul className="mt-6 space-y-3">
      {items.map((p) => (
        <li key={p} className={`flex gap-3 ${light ? "text-white/90" : "text-ink"}`}>
          <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${light ? "bg-white text-lagoon" : "bg-sea text-white"}`}><Glyph d={GLYPH.check} className="size-3.5" /></span>{p}
        </li>
      ))}
    </ul>
  );
}

/** Three short points with icons, divided by rules (Verkada's "built for compatibility" strip). */
export function Triplet({ items }: { items: { icon: string; title: string; body: string }[] }) {
  return (
    <ul className="grid gap-10 md:grid-cols-3 md:gap-0 md:divide-x md:divide-ink/10">
      {items.map((t, i) => (
        <li key={t.title} data-reveal style={delay(i * 90)} className="text-center md:px-8">
          <span className="mx-auto grid size-12 place-items-center rounded-full bg-lagoon/10 text-sea"><Glyph d={t.icon} className="size-6" /></span>
          <h3 className="mt-5 text-xl font-semibold">{t.title}</h3>
          <p className="mx-auto mt-2 max-w-[32ch] leading-relaxed text-ink-soft">{t.body}</p>
        </li>
      ))}
    </ul>
  );
}

/** A slim "request a demo" banner inside a section. */
export function DemoStrip({ title = "See it with your own menu", body = "Book a demo and we'll set DELVE up with your products, tables and staff." }: { title?: string; body?: string }) {
  return (
    <div data-reveal className="flex flex-col gap-5 rounded-2xl bg-band p-7 md:flex-row md:items-center md:justify-between md:p-8">
      <div>
        <p className="text-lg font-semibold">{title}</p>
        <p className="mt-1 text-ink-soft">{body}</p>
      </div>
      <a href={DEMO_HREF} className={btn.ink}>Book a demo</a>
    </div>
  );
}

/** Cards to other pages, each with its screen rising from the bottom and zooming on hover. */
export function MoreGrid({ title, items }: { title: string; items: SiteLink[] }) {
  return (
    <>
      <h2 data-reveal className={`${H2} max-w-[22ch]`}><Words text={title} /></h2>
      <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((it, i) => {
          const screen = it.img.includes("/bo-");
          return (
            <li key={it.href} data-reveal style={delay((i % 3) * 80)}>
              <Link href={it.href} className="group flex h-full flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-ink/8 transition-[box-shadow,translate] duration-300 hover:-translate-y-1 hover:shadow-[0_1.5rem_3rem_-1.5rem_rgb(0_24_26/0.45)]">
                <div className="p-6">
                  <span className="grid size-10 place-items-center rounded-full bg-lagoon/10 text-sea"><Glyph d={it.icon} /></span>
                  <h3 className="mt-4 text-xl font-semibold">{it.title}</h3>
                  <p className="mt-1.5 leading-relaxed text-ink-soft">{it.blurb}</p>
                  <span className="mt-4 inline-flex items-center gap-2 font-semibold text-sea">Learn more<Glyph d={GLYPH.right} className="size-4 transition-transform group-hover:translate-x-1" /></span>
                </div>
                <div className="relative mt-auto h-48 overflow-hidden bg-lagoon">
                  <Image src={it.img} alt="" width={screen ? 1120 : 540} height={screen ? 860 : 1200} sizes="(min-width: 1024px) 24rem, 90vw"
                    className={`absolute left-1/2 top-6 -translate-x-1/2 rounded-t-xl shadow-[0_-0.5rem_2rem_-1rem_rgb(0_0_0/0.6)] transition-transform duration-500 group-hover:-translate-y-2 group-hover:scale-[1.03] ${screen ? "w-[88%]" : "w-36 rounded-t-[1.4rem]"}`} />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Questions and answers; native disclosure, so it works without JavaScript. */
export function Faq({ items }: { items: [string, string][] }) {
  return (
    <div data-reveal className="divide-y divide-ink/10 border-y border-ink/10">
      {items.map(([q, a]) => (
        <details key={q} className="group py-1">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-semibold [&::-webkit-details-marker]:hidden">
            {q}
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-band text-ink transition-transform duration-300 group-open:rotate-45">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            </span>
          </summary>
          <p className="faq-a max-w-[70ch] pb-6 leading-relaxed text-ink-soft">{a}</p>
        </details>
      ))}
    </div>
  );
}

/** The closing call to action, shared by every page. */
export function DemoBand({ title = "See DELVE running your business", body = "Book a demo to see orders, payments and the books working together." }: { title?: string; body?: string }) {
  return (
    <section id="demo" className="scroll-mt-32 bg-brand text-ink">
      <Container className="grid items-center gap-8 py-16 md:grid-cols-[minmax(0,1fr)_auto] md:py-20">
        <div data-reveal>
          <h2 className="max-w-[26ch] text-[2rem] font-semibold leading-[1.1] tracking-[-0.02em] md:text-[2.6rem]">{title}</h2>
          <p className="mt-3 max-w-[50ch] text-lg leading-relaxed text-ink/80">{body}</p>
        </div>
        <a data-reveal href={DEMO_HREF} className={btn.ink}>Book a demo</a>
      </Container>
    </section>
  );
}

/** A running ticker of short facts (two rows drifting opposite ways). Pauses on hover; still and wrapped with reduced motion. */
export function Marquee({ rows, light = false }: { rows: string[][]; light?: boolean }) {
  return (
    <div className="space-y-3">
      {rows.map((items, r) => (
        <div key={r} className="marquee relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_7%,#000_93%,transparent)]">
          <ul className="marquee-track flex w-max" style={{ "--dur": `${38 + r * 9}s`, "--dir": r % 2 ? "reverse" : "normal" } as CSSProperties}>
            {[...items, ...items].map((t, i) => (
              <li key={i} aria-hidden={i >= items.length || undefined}
                className={`mr-3 flex shrink-0 items-center gap-2.5 rounded-full px-5 py-2.5 text-[0.95rem] font-medium ${light ? "bg-white/8 text-white ring-1 ring-white/12" : "bg-card text-ink ring-1 ring-ink/10"}`}>
                <span className="size-1.5 rounded-full bg-brand-hi" />{t}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** A large back-office window that grows to full size as it scrolls into view (scroll-driven, where the browser supports it). */
export function BigScreen({ eyebrow, title, body, img, alt, path, tone = "ink" }: { eyebrow?: string; title: string; body: string; img: string; alt: string; path: string; tone?: "ink" | "band" }) {
  const light = tone === "ink";
  return (
    <section className={`overflow-clip py-20 md:py-28 ${light ? "bg-ink text-white" : "bg-band"}`}>
      <Container>
        <Heading eyebrow={eyebrow} title={title} body={body} center light={light} />
        <div className="relative mt-14 md:mt-16">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-[10%] -bottom-10 top-10 rounded-full bg-[radial-gradient(closest-side,rgb(25_181_184/0.35),transparent)] blur-2xl" />
          <div className="scroll-zoom relative mx-auto max-w-[62rem] overflow-hidden rounded-2xl bg-reef shadow-[0_3rem_6rem_-2rem_rgb(0_0_0/0.7)] ring-1 ring-white/12">
            <div className="flex h-8 items-center gap-1.5 bg-[#0d3335] px-4">
              {[0, 1, 2].map((k) => <span key={k} className="size-2.5 rounded-full bg-white/25" />)}
              <span className="mx-auto rounded-full bg-white/10 px-4 py-0.5 text-xs text-white/60">delve · {path}</span>
            </div>
            <Image src={img} alt={alt} width={1120} height={860} sizes="(min-width: 1024px) 62rem, 95vw" className="block h-auto w-full" />
          </div>
        </div>
      </Container>
    </section>
  );
}
