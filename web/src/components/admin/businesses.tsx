"use client";
// Every business on the POS: is it on, is it paid, and the two switches that matter. Sales are the business's own and never shown.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { fmtAge } from "@/lib/client";
import { Badge, Button, cx, Empty, ErrorState, Input, Loading, Notice, PageHeader } from "../ui";
import { paidUntil, standing, type Business, type Group, type Overview } from "./account";
import { AccessDialog, NewBusiness, type AccessAction } from "./dialogs";
import { usePoll } from "./frame";

export const ago = (now: number, at?: number) => (at == null ? "Never" : now - at < 60_000 ? "Just now" : now - at < 86_400_000 ? `${fmtAge(now - at)} ago` : `${Math.floor((now - at) / 86_400_000)} d ago`);
export const TYPE = { restaurant: "Restaurant", retail: "Shop" } as const;
const FILTERS: { id: Group | "all"; label: string }[] = [{ id: "all", label: "All" }, { id: "due", label: "Payment due" }, { id: "active", label: "On" }, { id: "off", label: "Shut down" }];

export function Businesses() {
  const { data, error, reload } = usePoll<Overview>("/admin/overview");
  const router = useRouter();
  const [q, setQ] = useState(""), [filter, setFilter] = useState<Group | "all">("all");
  const [adding, setAdding] = useState(false), [action, setAction] = useState<AccessAction>(), [note, setNote] = useState<string>();
  const all = useMemo(() => (data?.businesses ?? []).map((b) => ({ b, s: standing(b, data!.serverTime) })).sort((x, y) => x.s.rank - y.s.rank), [data]);   // whoever needs you first, then by name
  if (!data) return error ? <ErrorState message={error} onRetry={reload} /> : <Loading />;

  const now = data.serverTime, count = (g: Group | "all") => (g === "all" ? all.length : all.filter((x) => x.s.group === g).length);
  const needle = q.trim().toLowerCase();
  const list = all.filter(({ b, s }) => (filter === "all" || s.group === filter) && (!needle || b.name.toLowerCase().includes(needle) || b.code.toLowerCase().includes(needle)));
  const act = (kind: AccessAction["kind"], b: Business) => { setNote(undefined); setAction({ kind, b }); };
  const buttons = (b: Business) => <>
    <Button small className="max-md:min-h-11" onClick={() => act("pay", b)} aria-label={`Record payment from ${b.name}`}>Payment</Button>
    <Button small className="max-md:min-h-11" variant={b.blocked ? "primary" : "secondary"} onClick={() => act(b.blocked ? "start" : "stop", b)} aria-label={`${b.blocked ? "Turn on" : "Shut down"} ${b.name}`}>{b.blocked ? "Turn on" : "Shut down"}</Button>
  </>;
  const who = (b: Business) => <Link href={`/admin?business=${b.id}`} className="group block min-w-0 rounded-lg py-1"><span className="block truncate font-medium group-hover:text-teal-hi">{b.name}</span><span className="block text-xs text-signal">{b.code} · {TYPE[b.vertical]}{b.mode === "demo" && " · Demo"}</span></Link>;

  return (
    <>
      <PageHeader title="Businesses" sub={`${data.totals.online} of ${data.totals.staff} staff online now`} actions={<Button variant="primary" onClick={() => setAdding(true)}>Add business</Button>} />
      <div className="space-y-3 empty:hidden">
        {error && <Notice>Showing the last data received. {error}</Notice>}
        {data.unavailable.length > 0 && <Notice tone="crit">Could not open the data of {data.unavailable.join(", ")}. Check the files on the server.</Notice>}
        {note && <Notice tone="teal">{note}</Notice>}
      </div>
      <div className="my-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 overflow-x-auto" role="group" aria-label="Show">
          {FILTERS.map((f) => <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={cx("min-h-11 shrink-0 rounded-xl px-3 text-sm md:min-h-9", filter === f.id ? "bg-teal/15 font-semibold text-teal-hi" : "text-signal hover:bg-raised hover:text-mist")}>{f.label} <span className="tnum">{count(f.id)}</span></button>)}
        </div>
        <Input type="search" aria-label="Search businesses" placeholder="Search by name or code" value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-64" />
      </div>
      {!list.length ? <Empty>{all.length ? "No business matches." : "No businesses yet. Add the first one."}</Empty> : <>
        <ul className="divide-y divide-line rounded-2xl border border-line bg-surface lg:hidden">
          {list.map(({ b, s }) => (
            <li key={b.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">{who(b)}<Badge tone={s.tone}>{s.label}</Badge></div>
              <p className="text-sm text-signal">{b.expiresAt === null ? "No end date" : `Paid until ${paidUntil(b)}`}<br />{b.online} of {b.staff} staff online, last used {ago(now, b.lastActivityAt).toLowerCase()}</p>
              <div className="flex gap-2">{buttons(b)}</div>
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto rounded-2xl border border-line bg-surface lg:block">
          <table className="w-full text-sm">
            <thead className="border-b border-line text-left text-xs text-signal"><tr>
              {["Business", "Status", "Paid until", "Staff online", "Last used"].map((h) => <th key={h} scope="col" className="px-4 py-2.5 font-medium whitespace-nowrap">{h}</th>)}<th scope="col"><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {list.map(({ b, s }) => (
                <tr key={b.id} className="hover:bg-raised/60">
                  <td className="max-w-72 px-4 py-2">{who(b)}</td>
                  <td className="px-4 py-2"><Badge tone={s.tone}>{s.label}</Badge></td>
                  <td className={cx("tnum px-4 py-2 whitespace-nowrap", b.expiresAt === null && "text-signal")}>{paidUntil(b)}</td>
                  <td className="tnum px-4 py-2 whitespace-nowrap">{b.online} <span className="text-signal">of {b.staff}</span></td>
                  <td className="px-4 py-2 whitespace-nowrap text-signal">{ago(now, b.lastActivityAt)}</td>
                  <td className="px-4 py-2"><div className="flex justify-end gap-2 whitespace-nowrap">{buttons(b)}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>}
      {adding && <NewBusiness now={now} onClose={() => setAdding(false)} onCreated={reload} onOpen={(id) => router.push(`/admin?business=${id}`)} />}
      {action && <AccessDialog action={action} now={now} onClose={() => setAction(undefined)} onDone={(n) => { setAction(undefined); setNote(n); reload(); }} />}
    </>
  );
}
