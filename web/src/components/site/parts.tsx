import Image from "next/image";
import type { ReactNode } from "react";

// Public site building blocks (app/page.tsx). Colours come from the fixed site tokens in globals.css,
// never from the app theme tokens (teal, mist, signal), which change with the per-device theme.

// Sales contact: WhatsApp chat with a ready-made greeting, and the same number to call.
export const PHONE = "+255 746 822 307";
export const PHONE_HREF = "tel:+255746822307";
export const DEMO_HREF = `https://wa.me/255746822307?text=${encodeURIComponent("Hello, I would like to book a demo of DELVE for my business.")}`;
/** Spread on every link to DEMO_HREF: WhatsApp opens in a new tab. */
export const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

const BTN = "inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full font-semibold transition-[transform,background-color,border-color,color] duration-200 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2";
export const btn = {
  brand: `${BTN} h-12 px-6 bg-brand text-ink hover:bg-brand-hi focus-visible:outline-brand`,
  ghostLight: `${BTN} h-12 px-6 border border-white/30 text-white hover:border-white/70 focus-visible:outline-white`,
  ink: `${BTN} h-12 px-6 bg-ink text-white hover:bg-reef focus-visible:outline-ink`,
  navInk: `${BTN} h-10 px-5 text-sm bg-ink text-white hover:bg-reef focus-visible:outline-ink`,
  navOutline: `${BTN} h-10 px-5 text-sm border border-ink/25 text-ink hover:border-ink/60 focus-visible:outline-ink`,
};

export function Container({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`mx-auto w-full max-w-[76rem] px-5 ${className}`}>{children}</div>;
}

// Glyph paths are the ones the back office uses (components/shell.tsx), plus arrows and a tick.
export const GLYPH = {
  tables: "M4 9h16M6 9v10M18 9v10M3 9l1-4h16l1 4",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  kitchen: "M6 3v8a3 3 0 0 0 3 3v7M9 3v6M12 3v8a3 3 0 0 1-3 3M18 3c-2 2-3 5-3 8h3v10",
  live: "M3 12h4l3-8 4 16 3-8h4",
  statements: "M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3",
  stock: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  people: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6",
  tax: "M6 18L18 6M8 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  left: "M19 12H5M11 6l-6 6 6 6",
  right: "M5 12h14M13 6l6 6-6 6",
  menu: "M4 7h16M4 12h16M4 17h16",
};

export function Glyph({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** A whole phone screenshot in a device frame. */
export function Phone({ src, alt, className = "", priority = false }: { src: string; alt: string; className?: string; priority?: boolean }) {
  return (
    <div className={`rounded-[2rem] bg-reef p-1.5 shadow-[0_2.5rem_4rem_-1.5rem_rgb(0_24_26/0.75)] ring-1 ring-white/10 ${className}`}>
      <Image src={src} alt={alt} width={540} height={1200} preload={priority} loading={priority ? "eager" : undefined} sizes="(min-width: 1024px) 17rem, 40vw" className="h-auto w-full rounded-[1.6rem]" />
    </div>
  );
}

/** A phone rising out of the bottom edge of its panel: only the top of the screen shows. */
export function RisingPhone({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div className="absolute inset-x-0 top-10 mx-auto w-[15rem] rounded-t-[2rem] bg-reef p-1.5 pb-0 shadow-[0_-0.5rem_2.5rem_-1rem_rgb(0_24_26/0.5)] ring-1 ring-white/10 md:w-[17rem]">
        <Image src={src} alt={alt} width={540} height={1200} sizes="17rem" className="h-auto w-full rounded-t-[1.6rem]" />
      </div>
    </div>
  );
}

/** A back-office screenshot rising out of the bottom of its panel, as wide as the panel allows. */
export function RisingScreen({ src, alt, width, height, className = "" }: { src: string; alt: string; width: number; height: number; className?: string }) {
  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div className="absolute inset-x-6 top-10 rounded-t-xl bg-reef p-1.5 pb-0 shadow-[0_-0.5rem_2.5rem_-1rem_rgb(0_24_26/0.5)] ring-1 ring-white/10 md:left-2 md:right-8">
        <Image src={src} alt={alt} width={width} height={height} sizes="(min-width: 768px) 34rem, 80vw" className="h-auto w-full rounded-t-lg" />
      </div>
    </div>
  );
}
