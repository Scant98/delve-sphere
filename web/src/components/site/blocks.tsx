import Image from "next/image";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { btn, Container, DEMO_HREF, EXTERNAL, Glyph, GLYPH } from "./parts";
import { Words } from "./words";

// Building blocks for the POS pages: split rows, a ruled list of points, questions, a big screen and the closing demo band. Motion: [data-reveal] (reveal.tsx) and the .pic-in image lift.

export const delay = (ms: number) => ({ "--delay": `${ms}ms` }) as CSSProperties;
export const H2 = "text-[2.1rem] font-semibold leading-[1.08] tracking-[-0.02em] md:text-5xl";

export function Section({ id, tone = "paper", className = "", children }: { id?: string; tone?: "paper" | "band" | "ink" | "reef"; className?: string; children: ReactNode }) {
  const tones = { paper: "bg-paper", band: "bg-band", ink: "bg-ink text-white", reef: "bg-reef text-white" };
  return <section id={id} className={`scroll-mt-32 py-20 md:py-28 ${tones[tone]} ${className}`}><Container>{children}</Container></section>;
}

export function Heading({ title, body, center = false, light = false }: { title: string; body?: string; center?: boolean; light?: boolean }) {
  return (
    <div data-reveal className={center ? "mx-auto max-w-[48rem] text-center" : ""}>
      <h2 className={`${H2} ${center ? "" : "max-w-[24ch]"}`}><Words text={title} /></h2>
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

/** Short points set as a ruled list: a heavy rule, a statement-sized title and a line of detail. Text only, for two
 *  to four items. */
export function Triplet({ items, light = false }: { items: { title: string; body: string }[]; light?: boolean }) {
  return (
    <ul className="grid gap-x-10 gap-y-10 [grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))]">
      {items.map((t, i) => (
        <li key={t.title} data-reveal style={delay(i * 90)} className={`border-t-2 pt-5 ${light ? "border-brand-hi" : "border-ink"}`}>
          <h3 className="max-w-[18ch] text-[1.5rem] font-semibold leading-[1.15] tracking-[-0.01em]">{t.title}</h3>
          <p className={`mt-3 max-w-[36ch] leading-relaxed ${light ? "text-fog/85" : "text-ink-soft"}`}>{t.body}</p>
        </li>
      ))}
    </ul>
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
export function DemoBand({ title = "See DELVE running your business", body = "Message us on WhatsApp and we'll show you DELVE with your own products and prices." }: { title?: string; body?: string }) {
  return (
    <section id="demo" className="scroll-mt-32 bg-brand text-ink">
      <Container className="grid items-center gap-8 py-16 md:grid-cols-[minmax(0,1fr)_auto] md:py-20">
        <div data-reveal>
          <h2 className="max-w-[26ch] text-[2rem] font-semibold leading-[1.1] tracking-[-0.02em] md:text-[2.6rem]">{title}</h2>
          <p className="mt-3 max-w-[50ch] text-lg leading-relaxed text-ink/80">{body}</p>
        </div>
        <a data-reveal href={DEMO_HREF} {...EXTERNAL} className={btn.ink}>Book a demo on WhatsApp</a>
      </Container>
    </section>
  );
}

/** A large back-office window that grows to full size as it scrolls into view (scroll-driven, where the browser supports it). */
export function BigScreen({ id, title, body, img, alt, path, children }: { id: string; title: string; body: string; img: string; alt: string; path: string; children?: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-32 overflow-clip bg-ink py-20 text-white md:py-28">
      <Container>
        <Heading title={title} body={body} center light />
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
        {children}
      </Container>
    </section>
  );
}
