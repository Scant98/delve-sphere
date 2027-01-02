"use client";
// Home (SPEC §12): today in a few lines, what needs doing next, the month so far, who is in. Not a second Live page.
import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef, type CSSProperties } from "react";
import type { Attention, HomeTill, HomeView as View } from "@/lib/home";
import { fmtAge, fmtTime } from "@/lib/client";
import { formatTzs, METHOD_LABEL } from "@/lib/money";
import { askDelve } from "./assistant";
import { Count, GlassClock, Ring } from "./bits";
import { useNow, useStore } from "./store";
import { cx, ErrorState, Loading } from "./ui";
import { useApi } from "./use-api";

const utc = (d: string) => new Date(`${d}T12:00:00Z`);
const weekday = (d: string) => utc(d).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
const longDate = (d: string) => utc(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const monthWord = (m: string) => utc(`${m}-15`).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const LINK = "inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-line bg-raised px-4 text-sm text-mist transition-colors hover:border-teal";
const LINK2 = "inline-flex min-h-11 items-center rounded-xl bg-surface px-4 text-sm text-mist transition-colors";
const shortDate = (d: string) => utc(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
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
const PRIMARY = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal px-5 text-sm font-medium text-on-accent transition-colors hover:bg-teal-hi";
/** DELVE's own photographs: decoration, never a claim about this menu. */
const PLATES = [["chapati", "right-[61%] top-6 w-40"], ["sambusa", "right-[40%] top-11 w-44"], ["cappuccino", "right-[20%] top-0 w-44"], ["juisi-ya-nanasi", "right-[3%] -top-3 w-40"]];
const hello = () => { const h = Number(new Date().toLocaleTimeString("en-GB", { timeZone: "Africa/Dar_es_Salaam", hour: "2-digit" }).slice(0, 2)); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

function Welcome({ v, name, business, restaurant }: { v: View; name: string; business: string; restaurant: boolean }) {
  const t = v.till;
  return (
    <section className="lg-soft relative rounded-3xl p-6 md:min-h-48 md:p-8">
      <div className="relative z-10 lg:max-w-[44%]">
        <h1 className="text-2xl font-semibold tracking-tight text-mist md:text-3xl">{hello()}, <span className="text-teal-hi">{name}</span></h1>
        <p className="mt-1 text-signal">{t ? <>{business}: <strong className="text-mist">{plural(t.orders, "sale")}</strong> today, <strong className="tnum text-mist">{formatTzs(t.gross)}</strong>. {compare(t, v.today)}</> : <>{business}. {longDate(v.today)}</>}</p>
        {t && <div className="mt-4 flex flex-wrap gap-2"><Link href="/pos" className={PRIMARY}>New order</Link><Link href={restaurant ? "/tables" : "/live"} className={LINK}>{restaurant ? "View tables" : "See it live"}</Link></div>}
      </div>
      {restaurant && <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 hidden w-[56%] lg:block">{PLATES.map(([n, at], i) => <Image key={n} src={`/menu/${n}.webp`} alt="" width={480} height={480} unoptimized priority={i > 1} className={cx("plate absolute h-auto", at)} style={{ "--i": i } as CSSProperties} />)}</div>}
      <GlassClock date={shortDate(v.today)} className="mt-4 md:absolute md:right-5 md:-bottom-4 md:z-10 md:mt-0" />
    </section>
  );
}

function Briefing({ v }: { v: View }) {
  const top = v.attention.slice(0, 2);
  return (
    <section aria-label="Delve AI" className="flex flex-col gap-4 rounded-3xl bg-raised p-5 sm:flex-row md:p-6">
      <Ring size={48} className="sm:mt-1" />
      <div className="min-w-0">
        <h2 className="font-semibold text-mist">Your briefing</h2>
        <p className="mt-1 max-w-prose text-mist">{v.till && compare(v.till, v.today)} {top.length ? top.map((a) => `${a.title}.`).join(" ") : "Nothing needs you right now."}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={PRIMARY} onClick={() => askDelve("What needs me today?")}>What needs me</button>
          {v.till && <><button type="button" className={LINK2} onClick={() => askDelve("Why did sales change this week?")}>Explain sales</button><button type="button" className={LINK2} onClick={() => askDelve("What do you expect for the next 7 days?")}>Next 7 days</button></>}
        </div>
      </div>
    </section>
  );
}

function Tile({ href, label, children, sub, tone }: { href: string; label: string; children: React.ReactNode; sub: string; tone?: boolean }) {
  return <li className="lg-soft rounded-2xl"><Link href={href} className="block h-full rounded-2xl p-4"><span className="text-sm text-signal">{label}</span><span className="mt-1 block text-2xl font-semibold text-mist">{children}</span><span className="mt-0.5 flex items-center gap-2 text-sm text-signal">{tone && <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: "var(--gold)" }} />}{sub}</span></Link></li>;
}
/** Straight from the live stream: it moves while you look. */
function RightNow({ t }: { t: HomeTill }) {
  const s = useStore(), now = useNow(30_000), open = s.orders.filter((o) => o.status === "open" || o.status === "billing"), seats = s.tables.filter((x) => x.active), busy = new Set(open.map((o) => o.tableId).filter(Boolean)).size;
  const bill = open.filter((o) => o.status === "billing").length, cook = open.flatMap((o) => o.items).filter((i) => !i.voided && (i.status === "new" || i.status === "preparing") && i.sentAt), first = Math.min(...cook.map((i) => i.sentAt!)), sold = s.products.filter((p) => !p.available).length;
  return (
    <section aria-labelledby="h-now">
      <h2 id="h-now" className="text-lg font-semibold text-mist">Right now</h2>
      <ul className="arrive mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {seats.length > 0 && <Tile href="/tables" label="Tables busy" sub={bill ? `${bill} waiting for the bill` : "No one is waiting for a bill"} tone={bill > 0}><Count value={busy} format={String} /><span className="text-base font-normal text-signal"> of {seats.length}</span></Tile>}
        <Tile href="/live" label="Still to pay" sub={plural(t.open.orders, "open order")}><Count value={t.open.value} format={formatTzs} /></Tile>
        {s.business?.modules.includes("kitchen") && <Tile href="/kitchen" label="In the kitchen" sub={cook.length && now ? `Longest wait ${fmtAge(now - first)}` : "Nothing is cooking"}><Count value={cook.length} format={(n) => plural(n, "dish", "dishes")} /></Tile>}
        <Tile href="/menu" label="Sold out" sub={sold ? "Guests cannot order these" : "Everything is on sale"} tone={sold > 0}><Count value={sold} format={(n) => plural(n, "item")} /></Tile>
      </ul>
    </section>
  );
}

const TONES = ["var(--chart-1)", "var(--chart-3)", "var(--gold)", "var(--chart-2)", "var(--chart-4)", "var(--chart-5)"];
function Sales({ t }: { t: HomeTill }) {
  const week = t.days.slice(-7), before = t.days.slice(-14, -7), sum = (l: typeof week) => l.reduce((a, d) => a + d.gross, 0), a = sum(week), b = sum(before.slice(0, 6)) + t.lastWeekGross, top = Math.max(1, ...week.map((d) => d.gross), ...before.map((d) => d.gross)), diff = b ? Math.round((a / b - 1) * 100) : null;
  const pays = Object.entries(t.byMethod).filter(([, v]) => v > 0).sort((x, y) => y[1] - x[1]), total = pays.reduce((n, [, v]) => n + v, 0), C = 2 * Math.PI * 40, ends = pays.map((_, i) => pays.slice(0, i).reduce((n, [, v]) => n + v, 0));
  return (
    <section aria-labelledby="h-sales">
      <div className="flex items-baseline justify-between gap-3"><h2 id="h-sales" className="text-lg font-semibold text-mist">Sales</h2><Link href="/reports" className="text-sm text-teal-hi underline-offset-4 hover:underline">Reports</Link></div>
      <div className="mt-3 grid gap-4 lg:grid-cols-[3fr_2fr]">
        <div className="lg-soft rounded-3xl p-5">
          <p className="text-sm text-signal">Last 7 days, today included</p>
          <p className="mt-0.5 text-3xl font-semibold tracking-tight text-mist"><Count value={a} format={formatTzs} /></p>
          <p className="text-sm text-signal">{diff === null ? "No sales in the 7 days before to compare with." : `${Math.abs(diff)}% ${diff >= 0 ? "more" : "less"} than the 7 days before, up to the same time.`}</p>
          <ul className="mt-5 flex h-44 items-end gap-2 sm:gap-3">{week.map((d, i) => (
            <li key={d.date} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-2 text-center" title={`${longDate(d.date)}: ${formatTzs(d.gross)}, ${plural(d.orders, "sale")}`}>
              <span className="flex flex-1 items-end justify-center gap-1"><i aria-hidden="true" className="tube block w-2.5 sm:w-3" style={{ height: `${Math.max(1, before[i].gross / top * 100)}%`, background: "var(--chart-5)", "--i": i } as CSSProperties} /><i aria-hidden="true" className="tube block w-5 sm:w-7" style={{ height: `${Math.max(1.5, d.gross / top * 100)}%`, background: i === 6 ? "var(--gold)" : TONES[i % 2 ? 3 : 0], "--i": i } as CSSProperties} /></span>
              <span className="text-xs text-signal">{i === 6 ? "Today" : weekday(d.date).slice(0, 3)}<span className="sr-only">: {formatTzs(d.gross)}</span></span>
            </li>))}</ul>
          <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-signal">{[["var(--chart-1)", "This week"], ["var(--gold)", "Today, so far"], ["var(--chart-5)", "Week before"]].map(([c, l]) => <span key={l} className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: c }} />{l}</span>)}</p>
        </div>
        <div className="lg-soft rounded-3xl p-5">
          <p className="text-sm text-signal">How people paid today</p>
          {total > 0 ? <div className="mt-3 flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
            <div className="relative size-40 shrink-0"><svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">{pays.map(([m, v], i) => <circle key={m} className="donut-part" cx="50" cy="50" r="40" fill="none" stroke={TONES[i]} strokeWidth="13" strokeDasharray={`${Math.max(0.5, v / total * C - 1.6)} ${C}`} strokeDashoffset={-ends[i] / total * C} />)}<circle cx="50" cy="50" r="43.500" fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth="1.6" /></svg>
              <p className="absolute inset-0 grid place-content-center text-center"><span className="text-xs text-signal">{plural(t.orders, "sale")}</span><span className="tnum font-semibold text-mist">{formatTzs(total).replace("TZS ", "")}</span></p></div>
            <ul className="w-full min-w-0 space-y-2 text-sm">{pays.map(([m, v], i) => <li key={m} className="flex items-center gap-2"><i aria-hidden="true" className="size-2.5 shrink-0 rounded-sm" style={{ background: TONES[i] }} /><span className="truncate">{METHOD_LABEL[m] ?? m}</span><span className="tnum ml-auto text-signal">{formatTzs(v)}</span></li>)}</ul>
          </div> : <p className="mt-3 text-signal">Nothing paid yet today.</p>}
        </div>
      </div>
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
    <div className="arrive space-y-9">
      <Welcome v={data} name={s.me!.name} business={s.business.name} restaurant={s.business.vertical === "restaurant"} />
      <Briefing v={data} />
      {data.till && <RightNow t={data.till} />}
      {data.till && <Sales t={data.till} />}
      <Needs items={data.attention} />
      <div className="grid gap-9 lg:grid-cols-2"><Month m={data.month} />{data.clocks && <WhoIsIn people={data.clockedIn} />}</div>
    </div>
  );
}
