"use client";
import { Glass } from "../glass";
// DELVE staff admin: sign-in, the menu, and the frame around every page. Not linked from the site or from a customer's back office.
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, ApiRequestError, errMsg } from "@/lib/client";
import { ThemePicker } from "../theme";
import { Button, cx, ErrorState, Field, Input, Loading, Notice } from "../ui";

export const STORE_TABS = { orders: "Orders", products: "Products", home: "Home page", customers: "Customers", settings: "Settings" } as const;
export type StoreTab = keyof typeof STORE_TABS;
export type Section = "businesses" | StoreTab;

const ICON: Record<Section, string> = {
  businesses: "M4 21V6l8-3 8 3v15M9 21v-5h6v5M8 9h2M14 9h2M8 13h2M14 13h2",
  orders: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  products: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  home: "M4 5h16v6H4zM4 15h7v5H4zM15 15h5v5h-5z",
  customers: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM8 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
};
const MENU: { group: string; items: { id: Section; label: string; href: string }[] }[] = [
  { group: "POS software", items: [{ id: "businesses", label: "Businesses", href: "/admin" }] },
  { group: "Store", items: (Object.keys(STORE_TABS) as StoreTab[]).map((id) => ({ id, label: STORE_TABS[id], href: `/admin/store?tab=${id}` })) },
];

const OUT = "delve-admin-out";
/** Any 401 brings the sign-in form back. */
export const signedOut = (e: unknown) => { if (e instanceof ApiRequestError && e.status === 401) window.dispatchEvent(new Event(OUT)); };

/** GET `path` now, every 15 s while the tab is visible, and when it becomes visible again. Keeps the last data on a failed refresh. */
export function usePoll<T>(path: string | null) {
  const [res, setRes] = useState<{ path: string; data?: T; error?: string }>();
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    if (!path) return;
    let stale = false;
    const load = () => api<T>(path).then(
      (data) => { if (!stale) setRes({ path, data }); },
      (e) => {
        if (stale) return;
        signedOut(e);
        setRes((p) => ({ path, data: p?.path === path ? p.data : undefined, error: errMsg(e) }));
      },
    );
    const visible = () => { if (!document.hidden) load(); };
    load();
    const t = setInterval(visible, 15_000);
    document.addEventListener("visibilitychange", visible);
    return () => { stale = true; clearInterval(t); document.removeEventListener("visibilitychange", visible); };
  }, [path, nonce]);
  const cur = res?.path === path ? res : undefined;
  return { data: cur?.data, error: cur?.error, reload: useCallback(() => setNonce((n) => n + 1), []) };
}

function Centered({ children }: { children: ReactNode }) {
  return <main className="grid min-h-dvh place-items-center p-4"><div className="w-full max-w-sm">{children}</div></main>;
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [key, setKey] = useState("");
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!key) return setErr("Enter the admin key");
    setBusy(true); setErr(undefined);
    try { await api("/admin/login", { method: "POST", body: { key } }); onDone(); }
    catch (x) { setErr(errMsg(x)); setBusy(false); }
  }
  return (
    <form onSubmit={submit} noValidate autoComplete="off" className="space-y-5">
      <div>
        <Image src="/delve-mark.png" alt="DELVE" width={499} height={373} className="h-12 w-auto" priority />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">DELVE admin</h1>
        <p className="mt-1 text-sm text-signal">For DELVE staff. Businesses sign in at <Link href="/login" className="text-teal-hi underline">the POS login</Link>.</p>
      </div>
      <Field label="Admin key" error={err}>{(id, d) => <Input id={id} aria-describedby={d} type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" autoFocus />}</Field>
      <Button type="submit" variant="primary" busy={busy} className="w-full">Sign in</Button>
    </form>
  );
}

export function AdminFrame({ active, children }: { active: Section; children: ReactNode }) {
  const [auth, setAuth] = useState<"checking" | "in" | "out" | "disabled" | "error">("checking");
  const [open, setOpen] = useState(false), [outError, setOutError] = useState<string>();
  const check = useCallback(() => api("/admin/session").then(() => setAuth("in"), (e) => {
    const status = e instanceof ApiRequestError ? e.status : 0;
    setAuth(status === 401 ? "out" : status === 403 ? "disabled" : "error");
  }), []);
  useEffect(() => {
    check();
    const out = () => setAuth("out");
    window.addEventListener(OUT, out);
    return () => window.removeEventListener(OUT, out);
  }, [check]);

  if (auth === "checking") return <Centered><Loading /></Centered>;
  if (auth === "error") return <Centered><ErrorState message="Cannot reach the server. Check your connection." onRetry={check} /></Centered>;
  if (auth === "disabled") return <Centered><Notice>The admin is switched off. Set <code>ADMIN_KEY</code> on the server and restart.</Notice></Centered>;
  if (auth === "out") return <Centered><SignIn onDone={() => setAuth("in")} /></Centered>;

  // Say so when it fails: the session would still be open for the next person on this computer.
  const signOut = async () => { try { await api("/admin/logout", { method: "POST" }); setOutError(undefined); setAuth("out"); } catch (e) { setOutError(`You are still signed in. ${errMsg(e)}`); } };
  const menu = (
    <nav aria-label="Admin" className="flex flex-col gap-1">
      {MENU.map((g) => (
        <div key={g.group} className="flex flex-col gap-1">
          <p className="px-3 pt-3 text-xs font-medium text-signal">{g.group}</p>
          {g.items.map((i) => (
            <Link key={i.id} href={i.href} onClick={() => setOpen(false)} aria-current={active === i.id ? "page" : undefined}
              className={cx("flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors md:min-h-9", active === i.id ? "bg-teal/15 text-teal-hi" : "text-signal hover:bg-raised hover:text-mist")}>
              <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[i.id]} /></svg>
              {i.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
  const foot = (
    <div className="space-y-3 text-sm text-signal">
      <a href="/hardware" target="_blank" rel="noopener" className="block px-3 py-1 hover:text-mist">Open the store ↗</a>
      <details><summary className="cursor-pointer px-3 py-1 hover:text-mist">Theme</summary><div className="mt-2"><ThemePicker compact /></div></details>
      {outError && <Notice tone="crit">{outError}</Notice>}
      <Button className="w-full" onClick={signOut}>Sign out</Button>
    </div>
  );
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-3 overflow-y-auto border-r border-line bg-surface p-4 md:flex">
        <Link href="/admin" className="flex items-center gap-3 rounded-xl px-2 py-1">
          <Image src="/delve-mark.png" alt="" width={499} height={373} className="h-8 w-auto" priority /><span className="font-semibold">DELVE admin</span>
        </Link>
        {menu}
        <div className="mt-auto pt-4">{foot}</div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-line bg-surface md:hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-2">
            <Link href="/admin" className="flex min-h-11 items-center gap-3"><Image src="/delve-mark.png" alt="" width={499} height={373} className="h-7 w-auto" /><span className="text-sm font-semibold">DELVE admin</span></Link>
            <Button variant="ghost" aria-label="Menu" aria-expanded={open} aria-controls="admin-menu" onClick={() => setOpen(!open)}>
              <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d={open ? "M6 6l12 12M18 6L6 18" : "M4 7h16M4 12h16M4 17h16"} /></svg>
            </Button>
          </div>
          {open && <div id="admin-menu" className="max-h-[calc(100dvh-61px)] space-y-4 overflow-y-auto border-t border-line p-3">{menu}{foot}</div>}
        </header>
        <main className="mx-auto max-w-6xl p-4 md:p-6">{children}</main>
        <Glass />
      </div>
    </div>
  );
}
