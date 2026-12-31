"use client";
import { useEffect } from "react";
import { fmtTime } from "@/lib/client";
import { translator } from "@/lib/pos/text";
import type { DeskReport, DeskView, Issue } from "@/lib/types";
import { useStore } from "./store";
import { useApi } from "./use-api";
import { Badge } from "./ui";

const t = translator("en");   // the back office is in English
const place = (i: Issue) => i.table ?? (i.orderNumber ? `Order #${i.orderNumber}` : "Guest");
/** For the owner: who had each problem, how long it took, and what keeps coming back. */
export function DeskCard() {
  const s = useStore(), boss = s.me?.role === "owner" || s.me?.role === "manager", on = !!s.business?.connect && boss, now = useApi<DeskView>(on ? "/issues" : null), month = useApi<DeskReport>(on ? "/issues/report" : null), { reload: a } = now, { reload: b } = month;
  useEffect(() => { a(); b(); }, [s.issues, a, b]);
  if (!on || !now.data || !month.data || (!month.data.total && !now.data.open.length)) return null;
  const { open, done } = now.data, r = month.data, times = (x: { name: string; count: number }) => `${x.name} ${x.count}`;
  return (
    <section className="mt-8" aria-labelledby="guest-problems">
      <h2 id="guest-problems" className="mb-3 text-lg font-semibold">Guest problems {open.length > 0 && <span className="text-warn">({open.length} open)</span>}</h2>
      <div className="mb-3 space-y-1 rounded-2xl border border-line bg-surface px-4 py-3">
        <p><strong className="tnum">{r.total}</strong> in the last 30 days{r.answer !== undefined && <>, usually answered in <strong className="tnum">{r.answer} min</strong></>}{r.solve !== undefined && <> and solved in <strong className="tnum">{r.solve} min</strong></>}. {r.happy > 0 && `${r.happy} ${r.happy === 1 ? "guest" : "guests"} said it was put right. `}{r.reopened > 0 && `${r.reopened} opened again.`}</p>
        <p className="text-sm text-signal">Most common: {r.kinds.slice(0, 3).map((k) => times({ ...k, name: t(`hd_k_${k.name}`) })).join(", ")}{r.dishes.length > 0 && `. Dishes: ${r.dishes.map(times).join(", ")}`}</p>
        {r.people.length > 0 && <p className="text-sm text-signal">Solved by: {r.people.map((p) => `${p.name} ${p.count} (${p.minutes} min)`).join(", ")}</p>}
      </div>
      <ul className="space-y-2">{[...open, ...done].map((i) => (
        <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-line bg-surface px-4 py-3">
          <span className="font-semibold">{place(i)}</span><span className="min-w-0 flex-1 text-sm break-words text-signal">{[t(`hd_k_${i.kind}`), i.item, fmtTime(i.at), i.solvedAt ? `${i.solver}, ${Math.max(1, Math.round((i.solvedAt - i.at) / 60_000))} min${i.fix ? `, ${t(`hd_f_${i.fix}`).toLowerCase()}` : ""}` : i.owner ? `with ${i.owner.name}` : "nobody has it yet", i.note].filter(Boolean).join(" · ")}</span>
          <Badge tone={i.status === "open" ? "warn" : i.status === "working" ? "teal" : "neutral"}>{i.happy ? "Guest is happy" : i.status === "solved" ? "Solved, guest asked" : i.status === "closed" ? "Solved" : i.status === "working" ? "Answered" : "Waiting"}</Badge>
        </li>))}</ul>
    </section>
  );
}
