"use client";
import { useEffect } from "react";
import { fmtTime } from "@/lib/client";
import { delaysNow } from "@/lib/pos/pulse";
import type { PulseReport } from "@/lib/types";
import { useNow, useStore } from "./store";
import { useApi } from "./use-api";
import { Badge } from "./ui";

/** For the owner: were guests told the truth about waiting today? */
export function PulseCard() {
  const s = useStore(), now = useNow(30_000), on = !!s.business?.pulse, { data, reload } = useApi<PulseReport>(on && s.me?.role !== "accountant" ? "/kitchen/pulse" : null);
  const told = s.orders.reduce((n, o) => n + (o.promise ? 1 + o.items.filter((i) => i.readyAt).length : 0), 0), late = delaysNow(s.business, now);
  useEffect(() => { reload(); }, [told, reload]);
  if (!on || !data) return null;
  return (
    <section className="mt-8" aria-labelledby="kitchen-pulse">
      <h2 id="kitchen-pulse" className="mb-3 text-lg font-semibold">Kitchen times</h2>
      <div className="rounded-2xl border border-line bg-surface px-4 py-3">
        {data.promised ? <p><strong className="tnum text-xl">{data.kept} of {data.promised}</strong> {data.promised === 1 ? "guest" : "guests"} got their food by the time they were told{data.moved > 0 && `. The time was changed for ${data.moved}`}.</p> : <p className="text-signal">No guest has been told a time and served yet today.</p>}
        {data.typical !== undefined && <p className="text-sm text-signal">Usual wait in the last 14 days: {data.typical} minutes from sending to ready.</p>}
        {late.length > 0 && <ul className="mt-2 flex flex-wrap gap-2">{late.map((d) => <li key={d.categoryId ?? "all"}><Badge tone="warn">{s.categories.find((c) => c.id === d.categoryId)?.name ?? "Whole kitchen"} +{d.minutes} min, {d.by}, until {fmtTime(d.until)}</Badge></li>)}</ul>}
      </div>
    </section>
  );
}
