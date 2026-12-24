"use client";
// DELVE staff: run the hardware store. Same sign-in as /admin.
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, ApiRequestError, errMsg } from "@/lib/client";
import { Centered, SignIn } from "../admin";
import { Button, cx, ErrorState, Loading, Notice } from "../ui";
import { Customers } from "./customers";
import { HomeCards } from "./home-cards";
import { Orders } from "./orders";
import { Products } from "./products";
import { Settings } from "./settings";

const TABS = { orders: "Orders", products: "Products and pictures", home: "Home page", customers: "Customers", settings: "Settings" } as const;
type Tab = keyof typeof TABS;

/** Loads one admin list. A 401 anywhere brings the sign-in form back. */
export function useAdmin<T>(path: string) {
  const [data, setData] = useState<T>(), [error, setError] = useState<string>(), [n, setN] = useState(0);
  useEffect(() => {
    let stale = false;
    api<T>(path).then((d) => { if (!stale) { setData(d); setError(undefined); } }, (e) => {
      if (stale) return;
      if (e instanceof ApiRequestError && e.status === 401) window.dispatchEvent(new Event("delve-admin-out"));
      setError(errMsg(e));
    });
    return () => { stale = true; };
  }, [path, n]);
  return { data, setData, error, reload: useCallback(() => setN((x) => x + 1), []) };
}
export function Waiting({ error, reload }: { error?: string; reload: () => void }) { return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />; }

export function StoreAdmin() {
  const [auth, setAuth] = useState<"checking" | "in" | "out" | "disabled">("checking"), [tab, setTab] = useState<Tab>("orders");
  useEffect(() => {
    api("/admin/store/settings").then(() => setAuth("in"), (e) => setAuth(e instanceof ApiRequestError && e.status === 403 ? "disabled" : "out"));
    const out = () => setAuth("out");
    window.addEventListener("delve-admin-out", out);
    return () => window.removeEventListener("delve-admin-out", out);
  }, []);
  if (auth === "checking") return <Centered><Loading /></Centered>;
  if (auth === "disabled") return <Centered><Notice>The admin is disabled. Set <code>ADMIN_KEY</code> on the server and restart.</Notice></Centered>;
  if (auth === "out") return <Centered><SignIn onDone={() => setAuth("in")} /></Centered>;
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 md:px-6">
          <div className="flex items-center gap-3"><Image src="/delve-mark.png" alt="DELVE" width={499} height={373} className="h-8 w-auto" priority /><span className="font-semibold">Hardware store</span></div>
          <div className="flex items-center gap-4 text-sm"><Link href="/hardware" target="_blank" className="hover:text-teal-hi">Open the shop</Link><Link href="/admin" className="hover:text-teal-hi">POS businesses</Link>
            <Button small onClick={async () => { await api("/admin/logout", { method: "POST" }).catch(() => {}); setAuth("out"); }}>Sign out</Button></div>
          <nav aria-label="Store admin" className="-mx-1 flex w-full gap-1 overflow-x-auto">
            {(Object.keys(TABS) as Tab[]).map((t) => <button key={t} type="button" aria-current={tab === t ? "page" : undefined} onClick={() => setTab(t)} className={cx("min-h-10 shrink-0 rounded-lg px-3 text-sm", tab === t ? "bg-raised font-semibold text-teal-hi" : "text-signal hover:text-mist")}>{TABS[t]}</button>)}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 md:p-6">
        {tab === "orders" && <Orders />}{tab === "products" && <Products />}{tab === "home" && <HomeCards />}{tab === "customers" && <Customers />}{tab === "settings" && <Settings />}
      </main>
    </div>
  );
}
