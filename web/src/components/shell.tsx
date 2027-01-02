"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useState, useSyncExternalStore, type ReactNode } from "react";
import { DEFAULT_WHATSAPP, waLink } from "@/lib/store";
import { Assistant } from "./assistant";
import { StoreProvider, useStore, type Conn } from "./store";
import { Button, Card, cx, ErrorState, Loading } from "./ui";

type Vis = { restaurant: boolean; kitchen: boolean; till: boolean };
interface NavItem { group?: string; href: string; label: string; icon: string; show: (v: Vis) => boolean }
const NAV: NavItem[] = [
  { href: "/home", label: "Home", icon: "M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5", show: () => true },
  { group: "Till", href: "/live", label: "Live", icon: "M3 12h4l3-8 4 16 3-8h4", show: (v) => v.till },
  { href: "/pos", label: "Open till", icon: "M4 5h16v10H4zM9 19h6M12 15v4M8 9h4", show: (v) => v.till },
  { href: "/pos?deliveries=1", label: "Deliveries", icon: "M5.5 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18.5 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 17v-4l-3-3 4-3 2 3h3M15 4.5h.01", show: (v) => v.till && v.restaurant },
  { href: "/kitchen", label: "Kitchen", icon: "M6 3v8a3 3 0 0 0 3 3v7M9 3v6M12 3v8a3 3 0 0 1-3 3M18 3c-2 2-3 5-3 8h3v10", show: (v) => v.till && v.kitchen },
  { href: "/orders", label: "Orders", icon: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6", show: () => true },
  { href: "/menu", label: "Menu", icon: "M4 6h16M4 12h16M4 18h10", show: (v) => v.till },
  { href: "/tables", label: "Tables", icon: "M4 9h16M6 9v10M18 9v10M3 9l1-4h16l1 4", show: (v) => v.till && v.restaurant },
  { href: "/reports", label: "Reports", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2", show: () => true },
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

/** Folded or open, kept on this device. */
const FOLD = "delve_rail", folds = new Set<() => void>();
const fold = { sub: (f: () => void) => { folds.add(f); return () => { folds.delete(f); }; }, get: () => { try { return localStorage.getItem(FOLD) === "1"; } catch { return false; } }, set: (v: boolean) => { try { localStorage.setItem(FOLD, v ? "1" : "0"); } catch { /* this page only */ } folds.forEach((f) => f()); } };

export function ConnIndicator({ conn }: { conn: Conn }) {
  const live = conn === "live";
  return (
    <span role="status" className={cx("inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium", live ? "border-teal/40 text-teal-hi" : "border-warn/40 text-warn")}>
      <span className={cx("size-2 rounded-full", live ? "bg-teal-hi" : "bg-warn")} style={live ? undefined : { animation: "pulse-dot 1.2s ease-in-out infinite" }} />
      {live ? "Live" : conn === "connecting" ? "Connecting" : "Reconnecting"}
    </span>
  );
}

function Inner({ children }: { children: ReactNode }) {
  const s = useStore();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const slim = useSyncExternalStore(fold.sub, fold.get, () => false);

  // Replaces the whole back office, so nothing loaded earlier can still be read or exported.
  if (s.paused) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <Image src="/delve-mark.png" alt="DELVE" width={72} height={54} />
        <h1 className="text-xl font-semibold">Your DELVE service is paused</h1>
        <p className="text-signal">Contact DELVE to turn it on again. Your data is kept, and this page opens by itself once the service is back.</p>
        <div className="flex gap-2">
          <a href={waLink(DEFAULT_WHATSAPP, "Hello, our DELVE service is paused. How can we turn it on again?")} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded-xl bg-teal px-4 text-sm font-semibold text-on-accent hover:bg-teal-hi">Message DELVE</a>
          <Button onClick={s.logout}>Sign out</Button>
        </div>
      </main>
    );
  }
  if (s.forbidden) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <Image src="/delve-mark.png" alt="DELVE" width={72} height={54} />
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
  const vis = { restaurant: s.business.vertical === "restaurant", kitchen: s.business.modules.includes("kitchen"), till: s.me.role !== "accountant" };
  const items = NAV.filter((n) => n.show(vis));

  const links = (small: boolean) => (
    <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
      {items.map((n) => {
        const active = path === n.href || path.startsWith(`${n.href}/`);
        return (
          <Fragment key={n.href}>
          {n.group && (small ? <hr className="mx-auto my-2 w-8 border-t border-line keep-line" /> : <p className="px-3 pt-3 text-xs font-medium text-signal">{n.group}</p>)}
          <Link
            href={n.href}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={cx("flex min-h-11 shrink-0 items-center rounded-xl font-medium transition-colors", small ? "flex-col justify-center gap-1 px-1 py-2 text-center text-[0.6875rem] leading-tight" : "gap-3 px-3 text-sm md:min-h-9", active ? "text-teal-hi" : "text-signal hover:text-mist")}
          >
            <Icon d={n.icon} /> {n.label}
          </Link>
          </Fragment>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh md:flex">
      {/* Desktop rail */}
      <aside className={cx("rail sticky top-0 hidden h-dvh shrink-0 flex-col gap-3 bg-surface p-3 md:flex", slim ? "w-24" : "w-60")}>
        <div className="flex items-center justify-between gap-2 px-1 pt-1">
          {!slim && <Image src="/delve-letters.png" alt="DELVE" width={400} height={60} className="h-auto w-28" priority />}
          <Button small variant="ghost" aria-pressed={slim} aria-label={slim ? "Open the menu" : "Fold the menu"} onClick={() => fold.set(!slim)} className={cx("min-h-11", slim && "mx-auto")}><Icon d={slim ? "M4 5h16v14H4zM9 5v14M13 9l3 3-3 3" : "M4 5h16v14H4zM9 5v14M16 9l-3 3 3 3"} /></Button>
        </div>
        {links(slim)}
        <Button small variant="ghost" className={cx("min-h-11", slim ? "flex-col gap-1 px-1 text-[0.6875rem]" : "justify-start")} onClick={s.logout}><Icon d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9" /> Sign out</Button>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Desktop bar */}
        <header className="no-print dv-top sticky top-0 z-20 hidden px-6 pt-3 pb-3 md:block">
          <div className="lg-soft mx-auto flex min-h-14 max-w-6xl items-center gap-4 rounded-2xl px-4">
            <Image src="/delve-mark.png" alt="" width={499} height={373} className="h-6 w-auto" />
            <p className="truncate font-semibold">{s.business.name}</p>
            <p className="hidden truncate text-sm text-signal lg:block">Code {s.business.code}</p>
            <div className="ml-auto flex items-center gap-4"><ConnIndicator conn={s.conn} /><p className="text-right text-sm leading-tight"><span className="block font-medium">{s.me.name}</span><span className="text-signal capitalize">{s.me.role}</span></p></div>
          </div>
        </header>
        {/* Mobile top bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2 md:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <Image src="/delve-mark.png" alt="DELVE" width={499} height={373} className="h-7 w-auto" />
            <span className="truncate text-sm font-semibold">{s.business.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <ConnIndicator conn={s.conn} />
            <Button small variant="ghost" className="min-h-11" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((o) => !o)} aria-label="Menu">
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={open ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
            </Button>
          </div>
        </header>
        {open && (
          <div id="mobile-nav" className="rail sticky top-[60px] z-20 max-h-[calc(100dvh-60px)] space-y-3 overflow-y-auto bg-surface p-3 md:hidden">
            {links(false)}
            <Button className="w-full" onClick={s.logout}>Sign out ({s.me.name})</Button>
          </div>
        )}
        <main className="mx-auto max-w-6xl p-4 pb-28 md:px-6 md:pt-3 print:p-0">
          {s.error && <Card className="mb-4 border-warn/40 text-warn">{s.error}</Card>}
          {s.ready ? children : <Loading label="Loading your business…" />}
        </main>
      </div>
      {s.ready && <Assistant />}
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
