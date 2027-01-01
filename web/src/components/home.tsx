"use client";
// Home (SPEC §12): today in one strong figure, what needs doing next, the month so far, how people paid, who is in. Not a second Live page.
import Link from "next/link";
import { useEffect, useRef } from "react";
import type { Attention, HomeTill, HomeView as View } from "@/lib/home";
import { fmtTime } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { methodName } from "@/lib/pay-methods";
import { Amount, LINK_MAIN, LINK_QUIET, TEXT_LINK } from "./office-bits";
import { Avatar } from "./sign-in";
import { useNow, useStore } from "./store";
import { Card, cx, ErrorState, Loading, PageHeader } from "./ui";
import { useApi } from "./use-api";

const utc = (d: string) => new Date(`${d}T12:00:00Z`);
const weekday = (d: string) => utc(d).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
const longDate = (d: string) => utc(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const monthWord = (m: string) => utc(`${m}-15`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const ACTION: Record<string, string> = {
  "/books": "Set up", "/month-end": "Month end", "/tax": "Tax", "/people": "Pay", "/suppliers": "Suppliers",
  "/stock": "Stock", "/bank": "Bank statement", "/orders": "Orders",
};
const DOT: Record<Attention["tone"], [string, string]> = { critical: ["bg-crit", "Urgent"], warn: ["bg-warn", "Soon"], info: ["bg-teal", "When you can"] };

/** By the clock in East Africa, whatever the device says. */
function greeting(now: number) {
  const h = new Date(now + 3 * 3600_000).getUTCHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function compare(t: HomeTill, today: string) {
  const day = `last ${weekday(today)}`, diff = t.gross - t.lastWeekGross;
  if (!t.gross && !t.lastWeekGross) return `Nothing sold yet, and nothing by this time ${day}.`;
  if (!diff) return `The same as ${day} by this time.`;
  return `${formatTzs(Math.abs(diff))} ${diff > 0 ? "more" : "less"} than ${day} by this time.`;
}

function Today({ t, today }: { t: HomeTill; today: string }) {
  return (
    <Card>
      <h2 className="text-lg font-medium">Today</h2>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <Amount n={t.gross} className="text-4xl font-semibold tracking-tight" />
        <span className="text-signal">taken from {plural(t.orders, "sale")}</span>
      </p>
      <p className="mt-1.5 text-signal">{compare(t, today)}</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 border-t border-line pt-3">
        <p className="py-1.5">
          {t.open.orders ? <>{plural(t.open.orders, "order")} open, <span className="tnum whitespace-nowrap">{formatTzs(t.open.value)}</span> still to pay</> : "No orders open"}
        </p>
        {t.open.orders > 0 && <Link href="/live" className={cx(TEXT_LINK, "inline-flex min-h-11 items-center")}>See them on Live</Link>}
      </div>
    </Card>
  );
}

function Needs({ items }: { items: Attention[] }) {
  return (
    <Card>
      <h2 className="text-lg font-medium">Needs your attention</h2>
      {items.length === 0 ? (
        <p className="mt-1 text-signal">Nothing needs you right now.</p>
      ) : (
        <ul className="-mb-3 mt-1 divide-y divide-line">
          {items.map((a) => (
            <li key={a.key} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
              <div className="flex min-w-0 gap-3">
                <span className={cx("mt-2 size-2 shrink-0 rounded-full", DOT[a.tone][0])} role="img" aria-label={DOT[a.tone][1]} />
                <div className="min-w-0">
                  <p className="font-medium">{a.title}</p>
                  <p className="mt-0.5 text-sm text-signal">{a.detail}</p>
                </div>
              </div>
              <Link href={a.href} className={cx(LINK_QUIET, "ml-5 self-start sm:ml-0 sm:self-center")}>{ACTION[a.href] ?? "Open"}</Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function HowPaid({ byMethod }: { byMethod: HomeTill["byMethod"] }) {
  const { business } = useStore();
  const methods = Object.entries(byMethod).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  return methods.length > 0 && (
    <Card>
      <h2 className="text-lg font-medium">How people paid today</h2>
      <ul className="-mb-2 mt-1 divide-y divide-line">
        {methods.map(([m, v]) => (
          <li key={m} className="flex items-baseline justify-between gap-4 py-2.5"><span className="min-w-0 break-words text-signal">{methodName(business, m)}</span><Amount n={v} className="font-semibold" /></li>
        ))}
      </ul>
    </Card>
  );
}

function Month({ m }: { m: View["month"] }) {
  const name = monthWord(m.month);
  return (
    <Card>
      <h2 className="text-lg font-medium">This month</h2>
      <dl className="mt-3 space-y-4">
        <div>
          <dt className="text-sm text-signal">Sales so far in {name}</dt>
          <dd className="mt-0.5"><Amount n={m.gross} className="text-2xl font-semibold tracking-tight" /></dd>
        </div>
        {m.profit !== undefined && (
          <div>
            <dt className="text-sm text-signal">{m.profit < 0 ? "Loss so far" : "Profit so far"}</dt>
            <dd className="mt-0.5"><Amount n={Math.abs(m.profit)} className={cx("text-2xl font-semibold tracking-tight", m.profit < 0 && "text-crit")} /></dd>
            <dd className="mt-0.5 text-sm text-signal">Provisional until {name} is closed. <Link href="/statements" className={TEXT_LINK}>Statements</Link></dd>
          </div>
        )}
      </dl>
    </Card>
  );
}

function WhoIsIn({ people }: { people: View["clockedIn"] }) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-medium">Who is in</h2>
        <Link href="/attendance" className={cx(TEXT_LINK, "-my-2 inline-flex min-h-11 items-center")}>Attendance</Link>
      </div>
      {people.length === 0 ? (
        <p className="mt-1 text-signal">Nobody is clocked in.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {people.map((p) => (
            <li key={p.employeeId} className="flex items-center gap-3">
              <Avatar name={p.name} className="size-9 text-sm" />
              <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span> <span className="tnum text-sm text-signal">since {fmtTime(p.since)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function HomeView() {
  const s = useStore(), now = useNow(60_000);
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
  if (!data || !now) return <Loading />;
  const t = data.till;
  return (
    <>
      <PageHeader title={s.me ? `${greeting(now)}, ${s.me.name}` : greeting(now)} sub={longDate(data.today)}
        actions={<>{t && <Link href="/pos" className={LINK_MAIN}>Open till</Link>}<Link href="/orders" className={LINK_QUIET}>See orders</Link></>} />
      <div className="grid items-start gap-4 *:min-w-0 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          {t && <Today t={t} today={data.today} />}
          <Needs items={data.attention} />
        </div>
        <div className="space-y-4">
          {t && <HowPaid byMethod={t.byMethod} />}
          <Month m={data.month} />
          {data.clocks && <WhoIsIn people={data.clockedIn} />}
        </div>
      </div>
    </>
  );
}
