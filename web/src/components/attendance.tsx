"use client";
// Attendance (SPEC §12): who is in, hours per person, and each day's times. Times are EAT.
import Link from "next/link";
import { useEffect, useState } from "react";
import { MAX_ATTENDANCE_DAYS, type AttendanceRecord, type AttendanceView as Data } from "@/lib/attendance";
import { ABSENCE_KINDS, type Absence, type PeopleView } from "@/lib/books";
import { eatDate, eatDateToMs, fmtTime } from "@/lib/client";
import { useApi } from "./use-api";
import { Status, TEXT_LINK } from "./office-bits";
import { Button, Card, Confirm, cx, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select } from "./ui";
import { DateField, fmtDay, FormShell, Head, Sub, SwitchRow, Table, Td, Th, useSubmit } from "./books/bits";
import { LEAVE } from "./work-bits";

const DAY = 86_400_000;
const now = () => Date.now();
const addDays = (d: string, n: number) => eatDate(eatDateToMs(d) + n * DAY);
const nextMonth = (m: string) => { const y = Number(m.slice(0, 4)), mo = Number(m.slice(5)); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, "0")}`; };
const span = (from: string, to: string) => Math.round((eatDateToMs(to) - eatDateToMs(from)) / DAY) + 1;
const monthEnd = (m: string) => addDays(`${nextMonth(m)}-01`, -1);
/** 9 h 05 */
const hrs = (ms: number) => { const m = Math.round(ms / 60_000); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
/** "YYYY-MM-DD" + "HH:mm" in EAT -> epoch ms. */
const at = (d: string, t: string) => eatDateToMs(d) + Number(t.slice(0, 2)) * 3_600_000 + Number(t.slice(3, 5)) * 60_000;

export function AttendanceView() {
  const [today] = useState(() => eatDate(now()));
  const [range, setRange] = useState({ from: `${today.slice(0, 7)}-01`, to: monthEnd(today.slice(0, 7)) });
  const [who, setWho] = useState("");
  const [edit, setEdit] = useState<AttendanceRecord | { employeeId: string; date: string } | null>(null);
  const [leave, setLeave] = useState<{ employeeId: string; name: string; date: string } | null>(null);
  const bad = range.to < range.from ? "The last day is before the first" : span(range.from, range.to) > MAX_ATTENDANCE_DAYS ? `Choose at most ${MAX_ATTENDANCE_DAYS} days` : null;
  const { data, error, loading, reload } = useApi<Data>(bad ? null : `/attendance?from=${range.from}&to=${range.to}`);
  const ppl = useApi<PeopleView>("/books/people");
  const reloadPeople = ppl.reload;
  useEffect(() => {
    const f = () => { reload(); reloadPeople(); };
    window.addEventListener("focus", f);
    return () => window.removeEventListener("focus", f);
  }, [reload, reloadPeople]);

  const month = range.from.slice(0, 7) === range.to.slice(0, 7) && range.from.endsWith("-01") && range.to === monthEnd(range.from.slice(0, 7)) ? range.from.slice(0, 7) : "";
  const header = (
    <>
      <PageHeader title="Attendance" sub="Times are Dar es Salaam time" actions={data && data.people.length > 0 ? <Button variant="primary" onClick={() => setEdit({ employeeId: who || data.people[0].employeeId, date: today })}>Add times</Button> : undefined} />
      <div className="mb-5 space-y-3">
        <div className="grid grid-cols-2 gap-3 *:first:col-span-2 sm:max-w-2xl sm:grid-cols-3 sm:*:first:col-span-1">
          <Field label="Month">{(id) => <Input id={id} type="month" value={month} onChange={(e) => e.target.value && setRange({ from: `${e.target.value}-01`, to: monthEnd(e.target.value) })} />}</Field>
          <DateField label="From" value={range.from} onChange={(v) => v && setRange((r) => ({ ...r, from: v }))} />
          <DateField label="To" value={range.to} min={range.from} onChange={(v) => v && setRange((r) => ({ ...r, to: v }))} />
        </div>
        {bad && <Notice>{bad}</Notice>}
      </div>
    </>
  );
  if (bad) return header;
  if (error) return <>{header}<ErrorState message={error} onRetry={reload} /></>;
  if (!data) return <>{header}<Loading /></>;

  const emp = new Map((ppl.data?.employees ?? []).map((e) => [e.id, e]));
  const linked = data.people.some((p) => p.staffId);
  if (data.people.length === 0) return <>{header}<Empty><span>No people yet. Add them in <Link href="/people" className={TEXT_LINK}>People &amp; pay</Link>, link each to their till login, then they clock in on the Clock page or in the POS app.</span></Empty></>;

  const inNow = data.people.filter((p) => p.open != null);
  const last = data.to < today ? data.to : today;
  const days: string[] = [];
  for (let d = last; d >= data.from; d = addDays(d, -1)) days.push(d);
  const employed = (id: string, d: string) => { const e = emp.get(id); return !e || (e.startedOn <= d && (!e.leftOn || e.leftOn >= d)); };
  const offOn = (id: string, d: string) => data.absences.find((a) => a.employeeId === id && a.fromDate <= d && d <= a.toDate);
  const recs = (id: string, d: string) => data.records.filter((r) => r.employeeId === id && r.date === d);
  const missed = (id: string) => days.filter((d) => employed(id, d) && !offOn(id, d) && recs(id, d).length === 0).length;
  const shown = data.people.filter((p) => !who || p.employeeId === who);

  return (
    <div className={cx("space-y-5", loading && "opacity-60")} aria-busy={loading}>
      {header}
      {!linked && <Empty>Link each person to their till login in People &amp; pay, then they clock in on the Clock page or in the POS app.</Empty>}

      <Card>
        <Head title="In now" />
        {inNow.length === 0 ? <p className="text-sm text-signal">Nobody is clocked in.</p> : (
          <ul className="-mt-1 divide-y divide-line">
            {inNow.map((p) => <li key={p.employeeId} className="flex items-center justify-between gap-3 py-2.5 last:pb-0"><span className="font-medium">{p.name}</span><span className="tnum text-sm text-signal"><span aria-hidden="true" className="mr-2 inline-block size-2 rounded-full bg-teal" />since {eatDate(p.open!) === today ? fmtTime(p.open!) : `${fmtDay(eatDate(p.open!))} ${fmtTime(p.open!)}`}</span></li>)}
          </ul>
        )}
      </Card>

      <Card>
        <Head title={`${fmtDay(data.from)} to ${fmtDay(data.to)}`} />
        <Table caption="Hours per person" head={<><Th>Name</Th><Th right>Days in</Th><Th right>Hours</Th><Th right>Not in</Th></>}>
          {data.people.map((p) => (
            <tr key={p.employeeId}>
              <Td><span className="font-medium">{p.name}</span>{p.job && <Sub>{p.job}</Sub>}{!p.staffId && <Sub>No till login</Sub>}</Td>
              <Td right>{p.days}</Td>
              <Td right strong>{hrs(p.hours)}</Td>
              <Td right>{missed(p.employeeId) || "–"}</Td>
            </tr>
          ))}
        </Table>
      </Card>

      <Card>
        <Head title="By day" sub="A day with no times and no leave is marked not in. It changes pay only if you record it as unpaid leave.">
          <Select aria-label="Person" className="sm:w-56" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option>{data.people.map((p) => <option key={p.employeeId} value={p.employeeId}>{p.name}</option>)}</Select>
        </Head>
        {days.length === 0 ? <Empty>These days have not come yet.</Empty> : (
          <div className="space-y-6">
            {days.map((d) => {
              const rows = shown.filter((p) => employed(p.employeeId, d) || recs(p.employeeId, d).length > 0);
              if (rows.length === 0) return null;
              return (
                <section key={d}>
                  <h3 className="pb-1 text-sm text-signal">{new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" })} {fmtDay(d)}</h3>
                  <ul className="divide-y divide-line border-t border-line text-sm">
                    {rows.map((p) => {
                      const rs = recs(p.employeeId, d), off = offOn(p.employeeId, d);
                      return (
                        <li key={p.employeeId} className="flex min-h-15 flex-wrap items-center justify-between gap-x-3 py-1.5">
                          <span className="min-w-28 text-[0.9375rem] font-medium">{p.name}</span>
                          <span className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                            {rs.map((r) => (
                              <button key={r.id} type="button" onClick={() => setEdit(r)} aria-label={`Change ${p.name}'s times on ${fmtDay(d)}`}
                                className="tnum min-h-11 rounded-xl bg-raised px-3 transition-colors hover:bg-tint">
                                {fmtTime(r.inAt)} to {r.outAt != null ? `${eatDate(r.outAt) === d ? "" : "next day "}${fmtTime(r.outAt)}` : "still in"}
                                {r.outAt != null && <span className="text-signal"> · {hrs(r.outAt - r.inAt)}</span>}
                                {r.source === "manual" && <span className="text-signal"> · typed</span>}
                              </button>
                            ))}
                            {off && <Status tone="neutral">{LEAVE[off.kind]}</Status>}
                            {rs.length === 0 && !off && <>
                              <Status tone="warn">Not in</Status>
                              <Button small variant="ghost" onClick={() => setLeave({ employeeId: p.employeeId, name: p.name, date: d })}>Record as leave…</Button>
                              <Button small variant="ghost" aria-label={`Add times for ${p.name} on ${fmtDay(d)}`} onClick={() => setEdit({ employeeId: p.employeeId, date: d })}>Add times</Button>
                            </>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </Card>

      {edit && <RecordForm people={data.people} initial={edit} today={today} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
      {leave && <LeaveForm {...leave} onClose={() => setLeave(null)} onDone={() => { setLeave(null); reload(); reloadPeople(); }} />}
      {ppl.error && !ppl.data && <p className="text-xs text-signal">Start and leave dates could not be loaded, so every day counts.</p>}
    </div>
  );
}

function RecordForm({ people, initial, today, onClose, onDone }: { people: Data["people"]; initial: AttendanceRecord | { employeeId: string; date: string }; today: string; onClose: () => void; onDone: () => void }) {
  const r = "id" in initial ? initial : null;
  const [employeeId, setEmployee] = useState(initial.employeeId);
  const [date, setDate] = useState(initial.date);
  const [tin, setIn] = useState(r ? fmtTime(r.inAt) : "08:00");
  const [tout, setOut] = useState(r?.outAt != null ? fmtTime(r.outAt) : r ? "" : "17:00");
  const [note, setNote] = useState(r?.note ?? "");
  const [del, setDel] = useState(false);
  const s = useSubmit(onDone);
  const d = useSubmit(onDone);
  const inAt = at(date, tin);
  let outAt = tout ? at(date, tout) : null;
  if (outAt !== null && outAt <= inAt) outAt += DAY;              // out after midnight
  function save() {
    if (!/^\d{2}:\d{2}$/.test(tin)) return s.setError("Enter the time in");
    if (inAt > now()) return s.setError("The time in has not come yet");
    if (outAt !== null && outAt > now()) return s.setError("The time out has not come yet");
    void s.submit(`/attendance/${r?.id ?? s.id}`, { employeeId, inAt, outAt, note: note.trim() || undefined }, "PUT");
  }
  const name = people.find((p) => p.employeeId === employeeId)?.name ?? "";
  if (del && r) return <Confirm title="Delete times" message={`Remove ${name}'s times on ${fmtDay(r.date)}, ${fmtTime(r.inAt)} to ${r.outAt != null ? fmtTime(r.outAt) : "still in"}?`} action="Delete" busy={d.busy} error={d.error} onClose={() => setDel(false)} onConfirm={() => d.submit(`/attendance/${r.id}`, {}, "DELETE")} />;
  return (
    <Modal title={r ? "Change times" : "Add times"} onClose={onClose} sticky={s.busy}>
      <FormShell action="Save" busy={s.busy} error={s.error} onCancel={onClose} onSubmit={save}>
        <Field label="Who">{(id) => <Select id={id} value={employeeId} onChange={(e) => setEmployee(e.target.value)}>{people.map((p) => <option key={p.employeeId} value={p.employeeId}>{p.name}</option>)}</Select>}</Field>
        <DateField label="Day" value={date} max={today} onChange={setDate} />
        <div className="grid grid-cols-2 gap-4">
          <Field label="In">{(id) => <Input id={id} type="time" required value={tin} onChange={(e) => setIn(e.target.value)} />}</Field>
          <Field label="Out" hint={outAt !== null && eatDate(outAt) !== date ? "Next day" : "Blank while still in"}>{(id, h) => <Input id={id} aria-describedby={h} type="time" value={tout} onChange={(e) => setOut(e.target.value)} />}</Field>
        </div>
        {outAt !== null && <p className="text-sm text-signal">{hrs(outAt - inAt)}</p>}
        <Field label="Note">{(id) => <Input id={id} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />}</Field>
        {r && <Button variant="ghost" className="-ml-4 text-crit" onClick={() => { d.setError(null); setDel(true); }}>Delete these times</Button>}
      </FormShell>
    </Modal>
  );
}

function LeaveForm({ employeeId, name, date, onClose, onDone }: { employeeId: string; name: string; date: string; onClose: () => void; onDone: () => void }) {
  const [kind, setKind] = useState<Absence["kind"]>("unpaid");
  const [toDate, setTo] = useState(date);
  const [paid, setPaid] = useState(false);
  const s = useSubmit(onDone);
  const isPaid = kind !== "unpaid" && paid;
  return (
    <Modal title={`Leave for ${name}`} onClose={onClose} sticky={s.busy}>
      <FormShell action="Save" busy={s.busy} error={s.error} onCancel={onClose} onSubmit={() => {
        if (toDate < date) return s.setError("The last day cannot be before the first");
        void s.submit(`/books/absences/${s.id}`, { employeeId, fromDate: date, toDate, kind, paid: isPaid }, "PUT");
      }}>
        <p className="text-sm">From {fmtDay(date)}</p>
        <Field label="Kind">{(id) => <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as Absence["kind"])}>{ABSENCE_KINDS.map((k) => <option key={k} value={k}>{LEAVE[k]}</option>)}</Select>}</Field>
        <DateField label="Last day" value={toDate} min={date} onChange={setTo} />
        <SwitchRow label="Paid as normal" hint={isPaid ? "Pay is not affected." : "These days come off their pay."} checked={isPaid} disabled={kind === "unpaid"} onChange={setPaid} />
      </FormShell>
    </Modal>
  );
}
