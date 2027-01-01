"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import { DEFAULT_WHATSAPP, waLink } from "@/lib/store";
import { StoreProvider, useStore, type Conn } from "./store";
import { Avatar } from "./sign-in";
import { Button, cx, ErrorState, Loading, Notice } from "./ui";

type Vis = { restaurant: boolean; kitchen: boolean; till: boolean; owner: boolean };
/** The menu is longer than most screens: the page you are on is always in sight. */
const intoView = (e: HTMLElement | null) => e?.scrollIntoView({ block: "nearest" });

interface NavItem { group?: string; href: string; label: string; icon: string; show: (v: Vis) => boolean }
const NAV: NavItem[] = [
  { href: "/home", label: "Home", icon: "M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5", show: () => true },
  { group: "Till", href: "/live", label: "Live", icon: "M3 12h4l3-8 4 16 3-8h4", show: (v) => v.till },
  { href: "/pos", label: "Open till", icon: "M4 5h16v10H4zM9 19h6M12 15v4M8 9h4", show: (v) => v.till },
  { href: "/kitchen", label: "Kitchen", icon: "M6 3v8a3 3 0 0 0 3 3v7M9 3v6M12 3v8a3 3 0 0 1-3 3M18 3c-2 2-3 5-3 8h3v10", show: (v) => v.till && v.kitchen },
  { href: "/orders", label: "Orders", icon: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6", show: () => true },
  { href: "/menu", label: "Menu", icon: "M4 6h16M4 12h16M4 18h10", show: (v) => v.till },
  { href: "/tables", label: "Tables", icon: "M4 9h16M6 9v10M18 9v10M3 9l1-4h16l1 4", show: (v) => v.till && v.restaurant },
  { href: "/reports", label: "Reports", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2", show: () => true },
  { href: "/corrections", label: "Sales correction", icon: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4M12 20h8", show: (v) => v.owner },
  { group: "Business", href: "/statements", label: "Statements", icon: "M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3", show: () => true },
  { href: "/money", label: "Money", icon: "M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 10v4M18 10v4", show: () => true },
  { href: "/bank", label: "Bank statement", icon: "M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18", show: () => true },
  { href: "/suppliers", label: "Suppliers", icon: "M3 7h11v9H3zM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", show: () => true },
  { href: "/stock", label: "Stock", icon: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8", show: () => true },
  { href: "/assets", label: "Assets", icon: "M4 20V9l8-5 8 5v11M9 20v-6h6v6M2 20h20", show: () => true },
  { href: "/tax", label: "Tax", icon: "M6 18L18 6M8 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM16 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", show: () => true },
  { href: "/month-end", label: "Month end", icon: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4", show: () => true },
  { href: "/journal", label: "Journal", icon: "M5 3h14v18H5zM9 3v18M12 8h4M12 12h4", show: () => true },
  { href: "/books", label: "Accounts & set-up", icon: "M4 5h7v15H4zM13 5h7v15h-7zM4 9h7M13 9h7", show: () => true },
  { group: "HR", href: "/people", label: "People & pay", icon: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6", show: () => true },
  { href: "/attendance", label: "Attendance", icon: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2", show: () => true },
  { href: "/schedule", label: "Shifts & leave", icon: "M3 5h18v16H3zM7 3v4M17 3v4M3 10h18M7 15h4", show: (v) => v.till },
  { href: "/my-work", label: "My work", icon: "M12 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8M4 21a8 8 0 0 1 16 0", show: () => true },
  { group: "System", href: "/staff", label: "Staff logins", icon: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 11a3 3 0 1 0 0-6M21 20c0-2-1.5-3.5-3.5-4.5", show: (v) => v.till },
  { href: "/apps", label: "Get the app", icon: "M12 4v11M8 11l4 4 4-4M5 20h14", show: () => true },
  { href: "/settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.3 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z", show: (v) => v.till },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export function ConnIndicator({ conn }: { conn: Conn }) {
  const live = conn === "live";
  return (
    <span role="status" className={cx("inline-flex shrink-0 items-center gap-2 text-sm font-medium", live ? "text-mist" : "text-warn")}>
      <span className={cx("size-2 rounded-full", live ? "bg-teal" : "bg-warn")} style={live ? undefined : { animation: "pulse-dot 1.2s ease-in-out infinite" }} />
      {live ? "Online" : conn === "connecting" ? "Connecting" : "Reconnecting"}
    </span>
  );
}

function Inner({ children }: { children: ReactNode }) {
  const s = useStore();
  const path = usePathname();
  const [open, setOpen] = useState(false);

  // Replaces the whole back office, so nothing loaded earlier can still be read or exported.
  if (s.paused) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <span role="img" aria-label="DELVE" className="brand-logo h-6" />
        <h1 className="text-xl font-semibold">Your DELVE service is paused</h1>
        <p className="text-signal">Contact DELVE to turn it on again. Your data is kept, and this page opens by itself once the service is back.</p>
        <div className="flex gap-2">
          <a href={waLink(DEFAULT_WHATSAPP, "Hello, our DELVE service is paused. How can we turn it on again?")} target="_blank" rel="noopener" className="accent-fill inline-flex min-h-11.5 items-center rounded-xl px-4 font-semibold">Message DELVE</a>
          <Button onClick={s.logout}>Sign out</Button>
        </div>
      </main>
    );
  }
  if (s.forbidden) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <span role="img" aria-label="DELVE" className="brand-logo h-6" />
        <h1 className="text-xl font-semibold">Back-office is for owners, managers and accountants</h1>
        <p className="text-signal">{s.me?.name ? `${s.me.name} is signed in as ${s.me.role}.` : "Your role has no access."} Please sign in with an owner, manager or accountant account. Open <a className="underline" href="/my-work">My work</a> for shifts, pay and leave.</p>
        <Button variant="primary" onClick={s.logout}>Sign out</Button>
      </main>
    );
  }
  if (!s.me || !s.business) {
    return s.error ? (
      <main className="mx-auto max-w-md p-6"><ErrorState message={s.error} onRetry={s.retry} /></main>
    ) : (
      <main className="grid min-h-dvh place-items-center"><Loading /></main>
    );
  }
  const vis = { restaurant: s.business.vertical === "restaurant", kitchen: s.business.modules.includes("kitchen"), till: s.me.role !== "accountant", owner: s.me.role === "owner" };
  const items = NAV.filter((n) => n.show(vis));

  const here = (href: string) => path === href || path.startsWith(`${href}/`);
  const links = (
    <nav aria-label="Main" className="no-scrollbar flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto pb-3">
      {items.map((n) => (
        <Fragment key={n.href}>
          {n.group && <p className="px-3 pt-4 pb-1 text-xs text-nav-soft">{n.group}</p>}
          <Link href={n.href} onClick={() => setOpen(false)} aria-current={here(n.href) ? "page" : undefined} ref={here(n.href) ? intoView : undefined}
            className={cx("flex min-h-11 shrink-0 items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium transition-colors md:pointer-fine:min-h-10", here(n.href) ? "bg-white/15 text-white" : "text-nav-soft hover:bg-white/10 hover:text-white")}>
            <Icon d={n.icon} /> {n.label}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
  const TABS = vis.till ? ["/home", "/orders", "/pos", "/live"] : ["/home", "/statements", "/money", "/reports"], tabs = TABS.map((h) => items.find((n) => n.href === h)).filter((n) => !!n);
  const outButton = <button type="button" onClick={s.logout} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-[0.9375rem] font-medium text-nav-soft transition-colors hover:bg-white/10 hover:text-white"><Icon d="M14 4H5v16h9M10 12h10M16 8l4 4-4 4" /> Sign out</button>;

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14.5rem_minmax(0,1fr)]">
      <aside className="on-nav sticky top-0 hidden h-dvh flex-col bg-nav px-2.5 pt-5 pb-2.5 md:flex">
        <Link href="/home" aria-label="DELVE, home" className="mb-3 inline-flex min-h-8 items-center px-3"><span className="brand-logo h-4.5" /></Link>
        {links}
        <div className="border-t border-white/15 pt-2">{outButton}</div>
      </aside>

      <div className="min-w-0 pb-20 md:pb-0 print:pb-0">
        <header className="sticky top-0 z-20 md:px-5 md:pt-2">
          <div className="flex min-h-14 items-center gap-3 border-b border-edge bg-surface px-4 shadow-card md:rounded-2xl md:border">
            <span role="img" aria-label="DELVE" className="brand-logo h-3.5 shrink-0 md:hidden" />
            <p className="min-w-0 flex-1 truncate font-semibold text-teal-hi">{s.business.name} <span className="ml-2 hidden text-sm font-normal text-signal sm:inline">Code {s.business.code}</span></p>
            <ConnIndicator conn={s.conn} />
            <div className="flex items-center gap-2.5"><Avatar name={s.me.name} className="size-9 text-sm" /><p className="hidden text-sm leading-tight md:block"><span className="block font-semibold">{s.me.name}</span><span className="text-signal capitalize">{s.me.role}</span></p></div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-5 md:px-6 md:py-6">
          {s.error && <div className="mb-4"><Notice>{s.error}</Notice></div>}
          {s.ready ? children : <Loading label="Loading your business…" />}
        </main>
      </div>

      {/* Phone: the four places used most, and everything else behind More */}
      <div id="mobile-nav" className="md:hidden">
        {open && <div className="on-nav fixed inset-0 z-30 flex flex-col bg-nav px-3 pt-4 pb-24"><p className="px-3 pb-1 text-sm text-nav-soft">{s.me.name}, {s.me.role}</p>{links}{outButton}</div>}
        <nav aria-label="Most used" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
          {tabs.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)} aria-current={!open && here(n.href) ? "page" : undefined} className={cx("flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium", !open && here(n.href) ? "text-teal-hi" : "text-signal")}>
              <span className={cx("grid h-8 place-items-center rounded-full px-4", n.href === "/pos" ? "accent-fill" : !open && here(n.href) && "bg-tint")}><Icon d={n.icon} /></span>{n.label}
            </Link>
          ))}
          <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={cx("flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium", open ? "text-teal-hi" : "text-signal")}>
            <span className={cx("grid h-8 place-items-center rounded-full px-4", open && "bg-tint")}><Icon d={open ? "M6 6l12 12M18 6L6 18" : "M5 12h.01M12 12h.01M19 12h.01"} /></span>{open ? "Close" : "More"}
          </button>
        </nav>
      </div>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <StoreProvider>
      <Inner>{children}</Inner>
    </StoreProvider>
  );
}
