"use client";
// Home (SPEC §12): today in a few lines, what needs doing next, the month so far, who is in. Not a second Live page.
import Link from "next/link";
import { useEffect, useRef } from "react";
import type { Attention, HomeTill, HomeView as View } from "@/lib/home";
import { fmtTime } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { methodName } from "@/lib/pay-methods";
import { useStore } from "./store";
import { cx, ErrorState, Loading } from "./ui";
import { useApi } from "./use-api";

const utc = (d: string) => new Date(`${d}T12:00:00Z`);
const weekday = (d: string) => utc(d).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
const longDate = (d: string) => utc(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const monthWord = (m: string) => utc(`${m}-15`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const LINK = "inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-line bg-raised px-4 text-sm text-mist transition-colors hover:border-teal";
const ACTION: Record<string, string> = {
  "/books": "Set up", "/month-end": "Month end", "/tax": "Tax", "/people": "Pay", "/suppliers": "Suppliers",
  "/stock": "Stock", "/bank": "Bank statement", "/orders": "Orders",
};
const DOT: Record<Attention["tone"], [string, string]> = { critical: ["bg-crit", "Urgent"], warn: ["bg-warn", "Soon"], info: ["bg-teal", "When you can"] };

function compare(t: HomeTill, today: string) {
  const day = `last ${weekday(today)}`, diff = t.gross - t.lastWeekGross;
  if (!t.gross && !t.lastWeekGross) return `Nothing sold yet, and nothing by this time ${day}.`;
  if (!diff) return `The same as ${day} by this time.`;
  return `${formatTzs(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than ${day} by this time.`;
}

function Today({ t, today }: { t: HomeTill; today: string }) {
  const { business } = useStore();
  const methods = Object.entries(t.byMethod).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  return (
    <section aria-labelledby="h-today">
      <h2 id="h-today" className="text-lg font-semibold text-mist">Today</h2>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="tnum text-3xl font-semibold tracking-tight text-mist">{formatTzs(t.gross)}</span>
        <span className="text-signal">taken from {plural(t.orders, "sale")}</span>
      </p>
      <p className="mt-1 text-sm text-signal">{compare(t, today)}</p>
      {methods.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="How people paid">
          {methods.map(([m, v]) => (
            <li key={m}><span className="text-signal">{methodName(business, m)}</span> <span className="tnum text-mist">{formatTzs(v)}</span></li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-sm text-mist">
        {t.open.orders
          ? <>{plural(t.open.orders, "order")} open, <span className="tnum">{formatTzs(t.open.value)}</span> still to pay. <Link href="/live" className="text-teal-hi underline-offset-4 hover:underline">See them on Live</Link></>
          : "No orders open."}
      </p>
    </section>
  );
}

function Needs({ items }: { items: Attention[] }) {
  return (
    <section aria-labelledby="h-needs">
      <h2 id="h-needs" className="text-lg font-semibold text-mist">Needs your attention</h2>
      {items.length === 0 ? (
        <p className="mt-2 text-signal">Nothing needs you right now.</p>
      ) : (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          {items.map((a) => (
            <li key={a.key} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 gap-3">
                <span className={cx("mt-1.5 size-2.5 shrink-0 rounded-full", DOT[a.tone][0])} role="img" aria-label={DOT[a.tone][1]} />
                <div className="min-w-0">
                  <p className="font-medium text-mist">{a.title}</p>
                  <p className="mt-0.5 text-sm text-signal">{a.detail}</p>
                </div>
              </div>
              <Link href={a.href} className={cx(LINK, "self-start sm:self-center")}>{ACTION[a.href] ?? "Open"}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Month({ m }: { m: View["month"] }) {
  const name = monthWord(m.month);
  return (
    <section aria-labelledby="h-month">
      <h2 id="h-month" className="text-lg font-semibold text-mist">This month</h2>
      <dl className="mt-2 grid gap-x-8 gap-y-3 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-signal">Sales so far in {name}</dt>
          <dd className="tnum mt-0.5 text-xl font-semibold text-mist">{formatTzs(m.gross)}</dd>
        </div>
        {m.profit !== undefined && (
          <div>
            <dt className="text-sm text-signal">{m.profit < 0 ? "Loss so far" : "Profit so far"}</dt>
            <dd className={cx("tnum mt-0.5 text-xl font-semibold", m.profit < 0 ? "text-crit" : "text-mist")}>{formatTzs(Math.abs(m.profit))}</dd>
            <dd className="mt-0.5 text-xs text-signal">Provisional until {name} is closed. <Link href="/statements" className="text-teal-hi underline-offset-4 hover:underline">Statements</Link></dd>
          </div>
        )}
      </dl>
    </section>
  );
}

function WhoIsIn({ people }: { people: View["clockedIn"] }) {
  return (
    <section aria-labelledby="h-in">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="h-in" className="text-lg font-semibold text-mist">Who is in</h2>
        <Link href="/attendance" className="text-sm text-teal-hi underline-offset-4 hover:underline">Attendance</Link>
      </div>
      {people.length === 0 ? (
        <p className="mt-2 text-signal">Nobody is clocked in.</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {people.map((p) => (
            <li key={p.employeeId} className="rounded-xl border border-line bg-surface px-3 py-2 text-sm">
              <span className="text-mist">{p.name}</span> <span className="tnum text-signal">since {fmtTime(p.since)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function HomeView() {
  const s = useStore();
  const { data, error, reload } = useApi<View>("/home");

  // Orders arrive over SSE: refetch at most once every 2 s while they keep changing.
  const seen = useRef(s.orders), timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    if (seen.current === s.orders) return;
    seen.current = s.orders;
    if (timer.current) return;
    timer.current = setTimeout(() => { timer.current = undefined; reload(); }, 2000);
  }, [s.orders, reload]);
  useEffect(() => () => clearTimeout(timer.current), []);

  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data || !s.business) return <Loading />;
  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-mist">{s.business.name}</h1>
        <p className="mt-0.5 text-sm text-signal">{longDate(data.today)}</p>
      </header>
      {data.till && <Today t={data.till} today={data.today} />}
      <Needs items={data.attention} />
      <Month m={data.month} />
      {data.clocks && <WhoIsIn people={data.clockedIn} />}
    </div>
  );
}
