"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PAGES } from "@/lib/site";
import { btn, DEMO_HREF, EXTERNAL } from "./parts";
import { MobileMenu } from "./mobile-menu";

const LINK = "flex h-11 items-center whitespace-nowrap rounded-full px-3 text-ink-soft transition-colors hover:text-ink aria-[current=page]:bg-band aria-[current=page]:font-semibold aria-[current=page]:text-ink xl:px-4";

/** One bar: DELVE home, the POS pages, the hardware store, log in and WhatsApp. Hardware stays visible when the rest folds into the menu. */
export function SiteHeader({ account }: { account: { href: string; label: string } | null }) {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 border-b border-ink/10 bg-paper">
      <div className="mx-auto flex h-[4.5rem] w-full max-w-[76rem] items-center gap-4 px-5 lg:gap-6">
        <Link href="/" aria-label="DELVE home" className="shrink-0">
          <Image src="/site/logo-ink.png" alt="DELVE" width={642} height={96} preload loading="eager" className="h-[1.4rem] w-auto" />
        </Link>
        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1 text-[0.95rem]">
            <li><Link href="/" className={LINK}>Home</Link></li>
            {PAGES.map((p) => <li key={p.href}><Link href={p.href} aria-current={path === p.href ? "page" : undefined} className={LINK}>{p.title}</Link></li>)}
            <li><Link href="/hardware" className={LINK}>Hardware store</Link></li>
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <Link href="/hardware" className="flex h-11 items-center px-2 font-semibold text-ink lg:hidden">Hardware</Link>
          {account && <Link href={account.href} className={`${btn.navOutline} max-sm:hidden`}>{account.label}</Link>}
          <a href={DEMO_HREF} {...EXTERNAL} className={`${btn.navInk} max-sm:hidden lg:max-xl:hidden`}>Chat on WhatsApp</a>
          <MobileMenu>
            {[{ href: "/", title: "Home" }, ...PAGES, { href: "/hardware", title: "Hardware store" }].map((p) => (
              <Link key={p.href} href={p.href} aria-current={path === p.href ? "page" : undefined} className="block rounded-xl px-4 py-3 text-ink hover:bg-band aria-[current=page]:bg-band aria-[current=page]:font-semibold">{p.title}</Link>
            ))}
            {account && <Link href={account.href} className="block rounded-xl px-4 py-3 text-ink hover:bg-band sm:hidden">{account.label}</Link>}
            <a href={DEMO_HREF} {...EXTERNAL} className={`${btn.navInk} mt-2 w-full`}>Book a demo on WhatsApp</a>
          </MobileMenu>
        </div>
      </div>
    </header>
  );
}
