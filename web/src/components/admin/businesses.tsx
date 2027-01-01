"use client";
// Every business on the POS: is it on, is it paid, and the two switches that matter. Sales are the business's own and never shown.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { fmtAge } from "@/lib/client";
import { Table, Tabs, Td, Th } from "../books/bits";
import { Status } from "../office-bits";
import { Button, Card, cx, Empty, ErrorState, Input, Loading, Notice, PageHeader } from "../ui";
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
    <Button small onClick={() => act("pay", b)} aria-label={`Record payment from ${b.name}`}>Payment</Button>
    <Button small variant={b.blocked ? "primary" : "secondary"} onClick={() => act(b.blocked ? "start" : "stop", b)} aria-label={`${b.blocked ? "Turn on" : "Shut down"} ${b.name}`}>{b.blocked ? "Turn on" : "Shut down"}</Button>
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
        <Tabs label="Show" tabs={FILTERS.map((f) => [f.id, `${f.label} ${count(f.id)}`] as const)} value={filter} onChange={setFilter} />
        <Input type="search" aria-label="Search businesses" placeholder="Search by name or code" value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-64" />
      </div>
      {!list.length ? <Empty>{all.length ? "No business matches." : "No businesses yet. Add the first one."}</Empty> : <>
        <ul className="card divide-y divide-line lg:hidden">
          {list.map(({ b, s }) => (
            <li key={b.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3">{who(b)}<Status tone={s.tone}>{s.label}</Status></div>
              <p className="text-sm text-signal">{b.expiresAt === null ? "No end date" : `Paid until ${paidUntil(b)}`}<br />{b.online} of {b.staff} staff online, last used {ago(now, b.lastActivityAt).toLowerCase()}</p>
              <div className="flex flex-wrap gap-2">{buttons(b)}</div>
            </li>
          ))}
        </ul>
        <Card className="max-lg:hidden">
          <Table caption="Businesses" head={<><Th>Business</Th><Th>Status</Th><Th>Paid until</Th><Th>Staff online</Th><Th>Last used</Th><Th><span className="sr-only">Actions</span></Th></>}>
            {list.map(({ b, s }) => (
              <tr key={b.id}>
                <Td className="max-w-72">{who(b)}</Td>
                <Td><Status tone={s.tone}>{s.label}</Status></Td>
                <Td className={cx("tnum whitespace-nowrap", b.expiresAt === null && "text-signal")}>{paidUntil(b)}</Td>
                <Td className="tnum whitespace-nowrap">{b.online} <span className="text-signal">of {b.staff}</span></Td>
                <Td className="whitespace-nowrap text-signal">{ago(now, b.lastActivityAt)}</Td>
                <td className="w-px py-1.5 pl-3"><div className="flex justify-end gap-2 whitespace-nowrap">{buttons(b)}</div></td>
              </tr>
            ))}
          </Table>
        </Card>
      </>}
      {adding && <NewBusiness now={now} onClose={() => setAdding(false)} onCreated={reload} onOpen={(id) => router.push(`/admin?business=${id}`)} />}
      {action && <AccessDialog action={action} now={now} onClose={() => setAction(undefined)} onDone={(n) => { setAction(undefined); setNote(n); reload(); }} />}
    </>
  );
}
