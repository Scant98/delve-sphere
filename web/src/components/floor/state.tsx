"use client";
import type { Order, Table } from "@/lib/types";
import { cx } from "../ui";

/** What a table is doing now, worked out from its orders (SPEC §4). `ready` adds to it: food is waiting to be carried out. */
export type TableStatus = "free" | "occupied" | "billing";
export interface TableNow { status: TableStatus; orders: Order[]; total: number; since?: number; ready: number }

export function tablesNow(tables: Table[], orders: Order[]): Map<string, TableNow> {
  const by = new Map<string, Order[]>();
  for (const o of orders) if (o.tableId && (o.status === "open" || o.status === "billing")) by.set(o.tableId, [...(by.get(o.tableId) ?? []), o]);
  return new Map(tables.map((t) => {
    const os = (by.get(t.id) ?? []).sort((a, b) => a.createdAt - b.createdAt);
    return [t.id, {
      status: os.some((o) => o.status === "billing") ? "billing" : os.length ? "occupied" : "free", orders: os, total: os.reduce((n, o) => n + o.total, 0),
      since: os[0]?.createdAt, ready: os.reduce((n, o) => n + o.items.filter((i) => !i.voided && i.status === "ready").length, 0),
    }];
  }));
}
export const FREE: TableNow = { status: "free", orders: [], total: 0, ready: 0 };

const D = {
  free: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z",
  occupied: "M8 8a2.7 2.7 0 1 0 0-5.4A2.7 2.7 0 0 0 8 8zM3 13.6c.4-2.6 2.4-4 5-4s4.600 1.400 5 4z",
  billing: "M4 2h8v12l-2-1.300-2 1.300-2-1.300L4 14zM6 5.500h4M6 8.500h4",
  ready: "M2 12.300h12M3.300 10a4.700 4.700 0 0 1 9.400 0zM8 5.300V3.700",
  lock: "M4.500 7.500h7v6h-7zM6 7.500V5.300a2 2 0 0 1 4 0v2.200",
};
const TONE = { free: "text-signal", occupied: "text-teal", billing: "text-warn", ready: "text-teal-hi", lock: "text-signal" };
export function StateIcon({ is, className = "size-4" }: { is: keyof typeof D; className?: string }) {
  return <svg viewBox="0 0 16 16" aria-hidden="true" className={cx("shrink-0", !className.includes("text-") && TONE[is], className)} fill={is === "occupied" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={D[is]} /></svg>;
}
