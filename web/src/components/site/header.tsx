"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PLATFORM, PRODUCTS, SOLUTIONS, type SiteLink } from "@/lib/site";
import { btn, DEMO_HREF, Glyph } from "./parts";
import { MobileMenu } from "./mobile-menu";

const MENUS = [
  { id: "products", label: "Products", items: PRODUCTS, lead: "One system for the whole business", feature: PRODUCTS[4] },
  { id: "businesses", label: "Businesses", items: SOLUTIONS, lead: "Made for how Tanzania does business", feature: SOLUTIONS[0] },
  { id: "platform", label: "Platform", items: PLATFORM, lead: "How the pieces fit together", feature: PLATFORM[0] },
] as const;

/** Site header with mega-menus (hover or click, Escape or outside click closes) and a disclosure menu on small screens. */
export function SiteHeader({ account }: { account: { href: string; label: string } | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const root = useRef<HTMLElement>(null);
  const path = usePathname();

  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("keydown", close);
    document.addEventListener("click", close);
    return () => { document.removeEventListener("keydown", close); document.removeEventListener("click", close); };
  }, []);

  const hover = (id: string | null) => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(id), id ? 90 : 160); };
  const menu = MENUS.find((m) => m.id === open);

  return (
    <header ref={root} className="sticky top-0 z-40 border-b border-ink/10 bg-paper/90 backdrop-blur-md" onPointerLeave={(e) => e.pointerType === "mouse" && hover(null)}>
      <div className="mx-auto flex h-[4.5rem] w-full max-w-[76rem] items-center gap-6 px-5 lg:gap-9">
        <Link href="/" aria-label="DELVE home" className="shrink-0" onClick={() => setOpen(null)}>
          <Image src="/site/logo-ink.png" alt="DELVE" width={642} height={96} priority className="h-[1.4rem] w-auto" />
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1 text-[0.95rem] text-ink-soft">
            {MENUS.map((m) => (
              <li key={m.id} onPointerEnter={(e) => e.pointerType === "mouse" && hover(m.id)}>
                <button type="button" aria-expanded={open === m.id} aria-controls={`menu-${m.id}`} onClick={() => setOpen(open === m.id ? null : m.id)}
                  className={`flex items-center gap-1 rounded-full px-3 py-2 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-ink ${open === m.id ? "text-ink" : ""}`}>
                  {m.label}
                  <svg viewBox="0 0 24 24" className={`size-4 transition-transform duration-200 ${open === m.id ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                </button>
              </li>
            ))}
            <li onPointerEnter={(e) => e.pointerType === "mouse" && hover(null)}><Link href="/payments" className={`rounded-full px-3 py-2 transition-colors hover:text-ink ${path === "/payments" ? "text-ink" : ""}`}>Payments</Link></li>
            <li onPointerEnter={(e) => e.pointerType === "mouse" && hover(null)}><Link href="/trust" className={`rounded-full px-3 py-2 transition-colors hover:text-ink ${path === "/trust" ? "text-ink" : ""}`}>Security</Link></li>
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {account && <Link href={account.href} className={`${btn.navOutline} max-sm:hidden`}>{account.label}</Link>}
          <a href={DEMO_HREF} className={`${btn.navInk} max-sm:hidden`}>Book a demo</a>
          <MobileMenu>
            {MENUS.map((m) => (
              <div key={m.id} className="border-b border-ink/10 pb-2 last:border-0">
                <p className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-ink-soft">{m.label}</p>
                {m.items.map((it) => <Link key={it.href} href={it.href} className="block rounded-xl px-4 py-2.5 text-ink hover:bg-band">{it.title}</Link>)}
              </div>
            ))}
            {account && <Link href={account.href} className="block rounded-xl px-4 py-3 text-ink hover:bg-band sm:hidden">{account.label}</Link>}
            <a href={DEMO_HREF} className={`${btn.navInk} mt-2 w-full`}>Book a demo</a>
          </MobileMenu>
        </div>
      </div>

      {/* Mega-menu panel */}
      <div className={`absolute inset-x-0 top-full hidden border-b border-ink/10 bg-paper shadow-[0_2rem_3rem_-2rem_rgb(0_24_26/0.35)] transition-[opacity,translate] duration-200 lg:block ${menu ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0"}`}
        onPointerEnter={(e) => e.pointerType === "mouse" && menu && hover(menu.id)}>
        {MENUS.map((m) => (
          <div key={m.id} id={`menu-${m.id}`} hidden={open !== m.id} className="mx-auto grid max-w-[76rem] grid-cols-[minmax(0,1fr)_20rem] gap-10 px-5 py-8">
            <div>
              <p className="text-sm font-medium text-ink-soft">{m.lead}</p>
              <ul className="mt-4 grid grid-cols-2 gap-1">
                {m.items.map((it, i) => <MenuItem key={it.href} item={it} index={i} active={path === it.href} onPick={() => setOpen(null)} />)}
              </ul>
            </div>
            <Link href={m.feature.href} onClick={() => setOpen(null)} className="group relative block overflow-hidden rounded-2xl bg-ink p-5 text-white">
              <p className="text-sm text-brand-hi">Featured</p>
              <p className="mt-1 text-lg font-semibold">{m.feature.title}</p>
              <div className="mt-4 h-36 overflow-hidden rounded-lg ring-1 ring-white/10">
                <Image src={m.feature.img} alt="" width={1120} height={860} sizes="18rem" className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105" />
              </div>
            </Link>
          </div>
        ))}
      </div>
    </header>
  );
}

function MenuItem({ item, index, active, onPick }: { item: SiteLink; index: number; active: boolean; onPick: () => void }) {
  return (
    <li className="menu-in" style={{ animationDelay: `${index * 35}ms` }}>
      <Link href={item.href} onClick={onPick} aria-current={active ? "page" : undefined}
        className={`group flex gap-4 rounded-xl p-3 transition-colors hover:bg-band ${active ? "bg-band" : ""}`}>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-lagoon/10 text-sea transition-colors group-hover:bg-sea group-hover:text-white"><Glyph d={item.icon} /></span>
        <span>
          <span className="block font-semibold text-ink">{item.title}</span>
          <span className="mt-0.5 block text-sm leading-snug text-ink-soft">{item.blurb}</span>
        </span>
      </Link>
    </li>
  );
}
