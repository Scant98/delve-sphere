"use client";
// DELVE staff: run the store. The frame, menu and sign-in are shared with /admin.
import { useCallback, useEffect, useState } from "react";
import { api, errMsg } from "@/lib/client";
import { AdminFrame, signedOut, STORE_TABS, type StoreTab } from "../admin/frame";
import { ErrorState, Loading } from "../ui";
import { Customers } from "./customers";
import { HomeCards } from "./home-cards";
import { Orders } from "./orders";
import { Products } from "./products";
import { Settings } from "./settings";

/** Loads one admin list. A 401 anywhere brings the sign-in form back. */
export function useAdmin<T>(path: string) {
  const [data, setData] = useState<T>(), [error, setError] = useState<string>(), [n, setN] = useState(0);
  useEffect(() => {
    let stale = false;
    api<T>(path).then((d) => { if (!stale) { setData(d); setError(undefined); } }, (e) => {
      if (stale) return;
      signedOut(e);
      setError(errMsg(e));
    });
    return () => { stale = true; };
  }, [path, n]);
  return { data, setData, error, reload: useCallback(() => setN((x) => x + 1), []) };
}
export function Waiting({ error, reload }: { error?: string; reload: () => void }) { return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />; }

const PAGE = { orders: Orders, products: Products, home: HomeCards, customers: Customers, settings: Settings };
export function StoreAdmin({ tab }: { tab?: string | string[] }) {
  const active: StoreTab = typeof tab === "string" && Object.hasOwn(STORE_TABS, tab) ? tab as StoreTab : "orders";
  const Tab = PAGE[active];
  return <AdminFrame active={active}><Tab key={active} /></AdminFrame>;
}
