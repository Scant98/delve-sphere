"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { StoreProvider, useStore, type Conn } from "./store";
import { Button, Card, cx, ErrorState, Loading } from "./ui";

interface NavItem { href: string; label: string; icon: string; show: (v: { restaurant: boolean; kitchen: boolean }) => boolean }
const NAV: NavItem[] = [
  { href: "/live", label: "Live", icon: "M3 12h4l3-8 4 16 3-8h4", show: () => true },
  { href: "/kitchen", label: "Kitchen", icon: "M6 3v8a3 3 0 0 0 3 3v7M9 3v6M12 3v8a3 3 0 0 1-3 3M18 3c-2 2-3 5-3 8h3v10", show: (v) => v.kitchen },
  { href: "/orders", label: "Orders", icon: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6", show: () => true },
  { href: "/menu", label: "Menu", icon: "M4 6h16M4 12h16M4 18h10", show: () => true },
  { href: "/tables", label: "Tables", icon: "M4 9h16M6 9v10M18 9v10M3 9l1-4h16l1 4", show: (v) => v.restaurant },
  { href: "/staff", label: "Staff", icon: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 11a3 3 0 1 0 0-6M21 20c0-2-1.5-3.5-3.5-4.5", show: () => true },
  { href: "/reports", label: "Reports", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2", show: () => true },
  { href: "/settings", label: "Settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.3 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z", show: () => true },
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

  if (s.forbidden) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <Image src="/delve-mark.png" alt="DELVE" width={72} height={54} />
        <h1 className="text-xl font-semibold">Back-office is for owners and managers</h1>
        <p className="text-signal">{s.me?.name ? `${s.me.name} is signed in as ${s.me.role}.` : "Your role has no access."} Please sign in with an owner or manager account.</p>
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
  const vis = { restaurant: s.business.vertical === "restaurant", kitchen: s.business.modules.includes("kitchen") };
  const items = NAV.filter((n) => n.show(vis));

  const links = (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {items.map((n) => {
        const active = path === n.href || path.startsWith(`${n.href}/`);
        return (
          <Link
            key={n.href}
            href={n.href}
            onClick={() => setOpen(false)}
            aria-current={active ? "page" : undefined}
            className={cx("flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors", active ? "bg-teal/15 text-teal-hi" : "text-signal hover:bg-raised hover:text-mist")}
          >
            <Icon d={n.icon} /> {n.label}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col gap-4 border-r border-line bg-surface p-4 md:flex">
        <Image src="/delve-wordmark.png" alt="DELVE" width={887} height={539} className="brand-wordmark mx-auto h-16 w-auto" priority />
        <div className="px-1">
          <p className="truncate font-semibold">{s.business.name}</p>
          <p className="text-xs text-signal">Code {s.business.code} · {s.business.vertical}</p>
        </div>
        {links}
        <div className="mt-auto space-y-3">
          <ConnIndicator conn={s.conn} />
          <p className="truncate text-xs text-signal">{s.me.name} ({s.me.role})</p>
          <Button className="w-full" onClick={s.logout}>Sign out</Button>
        </div>
      </aside>

      <div className="min-w-0">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-2 md:hidden">
          <div className="flex min-w-0 items-center gap-3">
            <Image src="/delve-mark.png" alt="DELVE" width={499} height={373} className="h-7 w-auto" />
            <span className="truncate text-sm font-semibold">{s.business.name}</span>
          </div>
          <div className="flex items-center gap-2">
            <ConnIndicator conn={s.conn} />
            <Button small variant="ghost" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((o) => !o)} aria-label="Menu">
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={open ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
            </Button>
          </div>
        </header>
        {open && (
          <div id="mobile-nav" className="sticky top-[53px] z-10 space-y-3 border-b border-line bg-surface p-3 md:hidden">
            {links}
            <Button className="w-full" onClick={s.logout}>Sign out ({s.me.name})</Button>
          </div>
        )}
        <main className="mx-auto max-w-6xl p-4 md:p-6">
          {s.error && <Card className="mb-4 border-warn/40 text-warn">{s.error}</Card>}
          {s.ready ? children : <Loading label="Loading your business…" />}
        </main>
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
