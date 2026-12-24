"use client";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CATEGORIES } from "@/lib/store";
import { useCart } from "./cart-store";
import { DeviceIcon, Icon } from "./icons";

export function StoreHeader({ open }: { open: boolean }) {
  const path = usePathname(), home = path === "/hardware";
  const count = useCart().reduce((n, l) => n + l.qty, 0);
  const [searching, setSearching] = useState(false);
  const links = (big: boolean) => (
    <nav aria-label="Departments" className={big ? "s-nav s-nav-big" : "s-nav"}>
      {big && <Link href="/hardware" aria-current="page"><DeviceIcon name="new" />What&rsquo;s New</Link>}
      {CATEGORIES.map((c) => <Link key={c.slug} href={`/hardware/c/${c.slug}`} aria-current={path === `/hardware/c/${c.slug}` ? "page" : undefined}>{big && <DeviceIcon name={c.slug} />}{c.name.replace(" equipment", "")}</Link>)}
    </nav>
  );
  return (
    <>
    {home && open && <TopStrip />}
    <header className={home ? "s-header s-header-home" : "s-header"}>
      <nav aria-label="DELVE" className="s-wrap s-site"><Link href="/">Home</Link><Link href="/software">Software</Link><Link href="/hardware" aria-current="true">Hardware</Link></nav>
      <div className="s-wrap s-bar">
        <div className="s-brand">
          <Link href="/hardware" aria-label="DELVE hardware store"><Image src="/site/logo-ink.png" width={642} height={96} alt="DELVE" /></Link>
          {open && <Link href="/hardware/track" className="s-pill"><Icon name="truck" size={16} />Track an order</Link>}
        </div>
        {!home && links(false)}
        <div className="s-tools">
          <button type="button" aria-label="Search" aria-expanded={searching} onClick={() => setSearching(!searching)}><Icon name={searching ? "close" : "search"} /></button>
          {open && <Link href="/hardware/cart" aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}><Icon name="cart" />{count > 0 && <b>{count > 99 ? "99+" : count}</b>}</Link>}
          {open && <Link href="/hardware/account" aria-label="Your account"><Icon name="user" /></Link>}
        </div>
      </div>
      {searching && (
        <form action="/hardware/search" className="s-wrap s-search" role="search">
          <Icon name="search" size={20} /><input name="q" type="search" autoFocus required maxLength={100} placeholder="Search by model, brand or feature" aria-label="Search the store" />
          <button className="s-btn">Search</button>
        </form>
      )}
      {home && links(true)}
    </header>
    </>
  );
}

/** The pastel strip above the menu. Stays closed once dismissed. */
function TopStrip() {
  const [show, setShow] = useState(true);
  useEffect(() => { try { if (localStorage.getItem("delve_strip") === "off") queueMicrotask(() => setShow(false)); } catch { /* show it */ } }, []);
  if (!show) return null;
  return (
    <aside className="s-strip" aria-label="Order tracking">
      <div className="s-wrap">
        <p>Already ordered from <strong>DELVE</strong>?</p>
        <Link href="/hardware/track" className="s-btn">Track your order</Link>
        <Link href="/hardware/account" className="s-link">Create an account</Link>
        <button type="button" aria-label="Close" onClick={() => { setShow(false); try { localStorage.setItem("delve_strip", "off"); } catch { /* this visit only */ } }}><Icon name="close" size={20} /></button>
      </div>
    </aside>
  );
}
