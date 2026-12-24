"use client";
import Link from "next/link";
import { useState } from "react";
import { ABSENCE_KINDS, type Absence, type Employee, type PayrollView, type Payslip, type PeopleView as PeopleData } from "@/lib/books";
import { downloadCsv } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { payslip, STATUTORY } from "@/lib/payroll";
import { useStore } from "../store";
import { useApi } from "../use-api";
import { Badge, Button, Card, Confirm, cx, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select, Toggle } from "../ui";
import { BooksGate, DateField, fmtDay, fmtMonth, FormShell, MoneyInput, num, parseMoney, Stat, Table, Tabs, Td, Th, useSubmit } from "./bits";
import { MonthSelect, UndoEntry, type Info } from "./month-end";
import { Payslips } from "./payslip";

const TABS = [["people", "People"], ["off", "Time off"], ["pay", "Payroll"]] as const;
const KIND: Record<Absence["kind"], string> = { annual: "Annual leave", sick: "Sick leave", maternity: "Maternity leave", unpaid: "Unpaid leave", other: "Other" };
const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000 + 1;
const working = (e: Employee, today: string) => !e.leftOn || e.leftOn >= today;

export function PeopleView() {
  return <BooksGate>{(info, reload) => <People info={info} reloadBooks={reload} />}</BooksGate>;
}

function People({ info, reloadBooks }: { info: Info; reloadBooks: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("people");
  const [printing, setPrinting] = useState<Payslip[] | null>(null);
  const [month, setMonth] = useState(info.today.slice(0, 7));
  const { data, error, reload } = useApi<PeopleData>("/books/people");
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const by = new Map(data.employees.map((e) => [e.id, e]));
  if (printing) return <Payslips slips={printing} people={by} onBack={() => setPrinting(null)} />;
  return (
    <>
      <PageHeader title="People & pay" sub="Amounts in TZS" />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === "people" ? <PeopleTab info={info} data={data} reload={reload} />
        : tab === "off" ? <TimeOff info={info} data={data} by={by} reload={reload} />
        : <>
            <div className="mb-4"><MonthSelect info={info} value={month} onChange={setMonth} /></div>
            <Payroll key={month} month={month} info={info} people={data} by={by} onPrint={setPrinting} reloadBooks={reloadBooks} />
          </>}
    </>
  );
}

// ---------- people ----------
function PeopleTab({ info, data, reload }: { info: Info; data: PeopleData; reload: () => void }) {
  const [edit, setEdit] = useState<Employee | "new" | null>(null);
  const { staff } = useStore();
  const login = (e: Employee) => staff.find((x) => x.id === e.staffId);
  const list = [...data.employees].sort((a, b) => Number(working(b, info.today)) - Number(working(a, info.today)) || a.name.localeCompare(b.name));
  const now = list.filter((e) => working(e, info.today) && e.startedOn <= info.today).length;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2"><Stat label="Working here" value={String(now)} /><Stat label="Salaries a month" value={formatTzs(data.monthlySalaries)} /></div>
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">People</h2><Button variant="primary" onClick={() => setEdit("new")}>Add person</Button></div>
        {list.length === 0 ? <Empty>No one yet. Add the people you pay; they do not need a till login.</Empty> : (
          <Table caption="People" head={<><Th>Name</Th><Th right>Salary</Th><Th>Started</Th><Th>Left</Th><Th>Deductions</Th><Th>Till login</Th><Th><span className="sr-only">Actions</span></Th></>}>
            {list.map((e) => (
              <tr key={e.id} className={working(e, info.today) ? undefined : "text-signal"}>
                <Td className="min-w-36"><span className="font-medium">{e.name}</span>{e.job && <span className="block text-xs text-signal">{e.job}</span>}{e.email && <span className="block text-xs text-signal">{e.email}</span>}</Td>
                <Td right>{num(e.salary)}</Td>
                <Td className="whitespace-nowrap">{fmtDay(e.startedOn)}</Td>
                <Td className="whitespace-nowrap">{e.leftOn ? fmtDay(e.leftOn) : "–"}</Td>
                <Td>{[e.paye && data.payroll.paye && "PAYE", e.nssf && data.payroll.nssf && "NSSF"].filter(Boolean).join(", ") || "None"}</Td>
                <Td className="whitespace-nowrap">{e.staffId ? (login(e)?.username ?? "Linked") : <span className="text-signal">None</span>}</Td>
                <Td right><Button small variant="ghost" aria-label={`Edit ${e.name}`} onClick={() => setEdit(e)}>Edit</Button></Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {edit && <PersonForm info={info} charges={data.payroll} employees={data.employees} initial={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
    </div>
  );
}

function PersonForm({ info, charges, employees, initial: e, onClose, onDone }: { info: Info; charges: PeopleData["payroll"]; employees: Employee[]; initial?: Employee; onClose: () => void; onDone: () => void }) {
  const { staff } = useStore();
  const [staffId, setStaffId] = useState(e?.staffId ?? "");
  const linkedTo = new Map(employees.filter((x) => x.staffId && x.id !== e?.id).map((x) => [x.staffId!, x.name]));
  const logins = staff.filter((x) => x.active || x.id === e?.staffId);
  const [f, setF] = useState({ name: e?.name ?? "", job: e?.job ?? "", phone: e?.phone ?? "", tin: e?.tin ?? "", nssfNo: e?.nssfNo ?? "", payTo: e?.payTo ?? "", salary: e ? e.salary.toLocaleString("en-US") : "", startedOn: e?.startedOn ?? info.today, leftOn: e?.leftOn ?? "" });
  const [paye, setPaye] = useState(e?.paye ?? true);
  const [nssf, setNssf] = useState(e?.nssf ?? true);
  const set = (k: keyof typeof f) => (v: string) => setF((o) => ({ ...o, [k]: v }));
  const s = useSubmit(onDone);
  const opt = (v: string) => v.trim() || undefined;
  function save() {
    const salary = parseMoney(f.salary);
    if (!f.name.trim()) return s.setError("Enter their name");
    if (salary === null) return s.setError("Enter the monthly salary");
    void s.submit(`/books/people/${e?.id ?? s.id}`, { name: f.name.trim(), job: opt(f.job), phone: opt(f.phone), tin: opt(f.tin), nssfNo: opt(f.nssfNo), payTo: opt(f.payTo), salary, paye, nssf, startedOn: f.startedOn, leftOn: opt(f.leftOn), staffId: staffId || null }, "PUT");
  }
  const input = (label: string, k: keyof typeof f, max: number, hint?: string, type?: string) => (
    <Field label={label} hint={hint}>{(id, d) => <Input id={id} aria-describedby={d} type={type} value={f[k]} onChange={(ev) => set(k)(ev.target.value)} maxLength={max} required={k === "name"} />}</Field>
  );
  return (
    <Modal title={e ? `Edit ${e.name}` : "Add person"} onClose={onClose} sticky wide>
      <FormShell action="Save" busy={s.busy} error={s.error} onCancel={onClose} onSubmit={save}>
        <div className="grid gap-4 sm:grid-cols-2">
          {input("Full name", "name", 80)}
          {input("Job", "job", 60)}
          <Field label="Monthly salary (TZS)" hint="Before deductions. A change applies to every month not yet paid.">{(id, d) => <MoneyInput id={id} aria-describedby={d} value={f.salary} onChange={set("salary")} required />}</Field>
          {input("Phone", "phone", 30, undefined, "tel")}
          <DateField label="Started on" value={f.startedOn} onChange={set("startedOn")} />
          <Field label="Last day" hint="Leave blank while they work here. Pay stops after this day.">{(id, d) => <Input id={id} aria-describedby={d} type="date" value={f.leftOn} min={f.startedOn || undefined} onChange={(ev) => set("leftOn")(ev.target.value)} />}</Field>
          {input("TIN", "tin", 30)}
          {input("NSSF number", "nssfNo", 30)}
          <div className="sm:col-span-2">{input("Pay to", "payTo", 100, "Bank account, or mobile money number and name.")}</div>
          <div className="sm:col-span-2">
            <Field label="Till login" hint="Use an individual login only. Linking grants access to this person’s shifts, leave, contact details and all payslips.">{(id, d) => (
              <Select id={id} aria-describedby={d} value={staffId} onChange={(ev) => setStaffId(ev.target.value)}>
                <option value="">None</option>
                {logins.map((x) => <option key={x.id} value={x.id} disabled={linkedTo.has(x.id)}>{x.name} ({x.username}){linkedTo.has(x.id) ? `, linked to ${linkedTo.get(x.id)}` : ""}</option>)}
              </Select>
            )}</Field>
          </div>
        </div>
        {([["Take PAYE", paye, setPaye, charges.paye, "PAYE"], ["Take NSSF", nssf, setNssf, charges.nssf, "NSSF"]] as const).map(([label, v, on, allowed, what]) => (
          <div key={label} className="flex items-center justify-between gap-3 text-sm">
            <span>{label}{!allowed && <span className="block text-xs text-signal">{what} is switched off for the whole business in Accounts &amp; set-up.</span>}</span>
            <Toggle label={label} checked={v} onChange={on} />
          </div>
        ))}
      </FormShell>
    </Modal>
  );
}

// ---------- time off ----------
function TimeOff({ info, data, by, reload }: { info: Info; data: PeopleData; by: Map<string, Employee>; reload: () => void }) {
  const [edit, setEdit] = useState<Absence | "new" | null>(null);
  const [del, setDel] = useState<Absence | null>(null);
  const s = useSubmit(() => { setDel(null); reload(); });
  const list = [...data.absences].sort((a, b) => b.fromDate.localeCompare(a.fromDate));
  const name = (a: Absence) => by.get(a.employeeId)?.name ?? "Unknown";
  return (
    <>
      <Card>
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-xl"><h2 className="text-lg font-semibold">Time off</h2><p className="text-sm text-signal">Unpaid days reduce that month&apos;s pay: salary ÷ days in the month, for each calendar day. Paid time off is only a record. Unpaid days in a month already paid cannot change until that pay run is undone.</p></div>
          <Button variant="primary" disabled={data.employees.length === 0} onClick={() => setEdit("new")}>Add time off</Button>
        </div>
        {list.length === 0 ? <Empty>{data.employees.length ? "No time off recorded." : "Add people first."}</Empty> : (
          <Table caption="Time off" head={<><Th>Person</Th><Th>Kind</Th><Th>Dates</Th><Th right>Days</Th><Th>Pay</Th><Th><span className="sr-only">Actions</span></Th></>}>
            {list.map((a) => (
              <tr key={a.id}>
                <Td className="min-w-32"><span className="font-medium">{name(a)}</span>{a.note && <span className="block text-xs text-signal">{a.note}</span>}</Td>
                <Td className="whitespace-nowrap">{KIND[a.kind]}</Td>
                <Td className="whitespace-nowrap">{a.fromDate === a.toDate ? fmtDay(a.fromDate) : `${fmtDay(a.fromDate)} to ${fmtDay(a.toDate)}`}</Td>
                <Td right>{days(a.fromDate, a.toDate)}</Td>
                <Td><Badge tone={a.paid ? "neutral" : "warn"}>{a.paid ? "Paid" : "Unpaid"}</Badge></Td>
                <Td right><Button small variant="ghost" aria-label={`Edit time off for ${name(a)}`} onClick={() => setEdit(a)}>Edit</Button><Button small variant="ghost" aria-label={`Delete time off for ${name(a)}`} onClick={() => { s.setError(null); setDel(a); }}>Delete</Button></Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {edit && <AbsenceForm info={info} employees={data.employees} initial={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
      {del && <Confirm title="Delete time off" message={`Remove ${KIND[del.kind].toLowerCase()} for ${name(del)}, ${fmtDay(del.fromDate)} to ${fmtDay(del.toDate)}?`} action="Delete" busy={s.busy} error={s.error} onClose={() => setDel(null)} onConfirm={() => s.submit(`/books/absences/${del.id}`, {}, "DELETE")} />}
    </>
  );
}

function AbsenceForm({ info, employees, initial: a, onClose, onDone }: { info: Info; employees: Employee[]; initial?: Absence; onClose: () => void; onDone: () => void }) {
  const list = [...employees].filter((e) => working(e, info.today) || e.id === a?.employeeId).concat(employees.filter((e) => !working(e, info.today) && e.id !== a?.employeeId));
  const [employeeId, setEmployee] = useState(a?.employeeId ?? list[0]?.id ?? "");
  const [kind, setKind] = useState<Absence["kind"]>(a?.kind ?? "annual");
  const [fromDate, setFrom] = useState(a?.fromDate ?? info.today);
  const [toDate, setTo] = useState(a?.toDate ?? info.today);
  const [paid, setPaid] = useState(a?.paid ?? true);
  const [note, setNote] = useState(a?.note ?? "");
  const s = useSubmit(onDone);
  const isPaid = kind !== "unpaid" && paid;
  function save() {
    if (toDate < fromDate) return s.setError("The last day cannot be before the first");
    void s.submit(`/books/absences/${a?.id ?? s.id}`, { employeeId, kind, fromDate, toDate, paid: isPaid, note: note.trim() || undefined }, "PUT");
  }
  return (
    <Modal title={a ? "Edit time off" : "Add time off"} onClose={onClose} sticky>
      <FormShell action="Save" busy={s.busy} error={s.error} onCancel={onClose} onSubmit={save}>
        <Field label="Who">{(id) => <Select id={id} value={employeeId} required onChange={(e) => setEmployee(e.target.value)}>{list.map((e) => <option key={e.id} value={e.id}>{e.name}{working(e, info.today) ? "" : " (left)"}</option>)}</Select>}</Field>
        <Field label="Kind">{(id) => <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as Absence["kind"])}>{ABSENCE_KINDS.map((k) => <option key={k} value={k}>{KIND[k]}</option>)}</Select>}</Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DateField label="First day" value={fromDate} onChange={(v) => { setFrom(v); if (toDate < v) setTo(v); }} />
          <DateField label="Last day" value={toDate} onChange={setTo} min={fromDate} />
        </div>
        <div className="flex items-center justify-between gap-3 text-sm">
          <span>Paid as normal<span className="block text-xs text-signal">{isPaid ? "Pay is not affected." : `${fromDate && toDate >= fromDate ? days(fromDate, toDate) : 0} calendar days come off their pay.`}</span></span>
          <Toggle label="Paid as normal" checked={isPaid} disabled={kind === "unpaid"} onChange={setPaid} />
        </div>
        <Field label="Note">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />}</Field>
      </FormShell>
    </Modal>
  );
}

// ---------- payroll ----------
const cost = (p: Payslip) => p.gross + p.nssfEmployer + p.wcf + p.sdl;
const sum = (rows: Payslip[], f: (p: Payslip) => number) => rows.reduce((t, p) => t + f(p), 0);
const Salary = ({ p }: { p: Payslip }) => <>{num(p.salary)}{p.cut > 0 && <span className="block text-xs text-warn">−{p.cut.toLocaleString("en-US")}, {p.unpaidDays} unpaid</span>}</>;
const plain = (n: number) => n.toLocaleString("en-US");

function Payroll({ month, info, people, by, onPrint, reloadBooks }: { month: string; info: Info; people: PeopleData; by: Map<string, Employee>; onPrint: (p: Payslip[]) => void; reloadBooks: () => void }) {
  const { data, error, loading, reload } = useApi<PayrollView>(`/books/payroll?month=${month}`);
  const [adj, setAdj] = useState<Record<string, { bonus?: string; advance?: string }>>({});
  const accounts = info.accounts.filter((a) => a.line === "CASH" && a.active);
  const [account, setAccount] = useState(accounts[0]?.code ?? "");
  const [asking, setAsking] = useState(false);
  const [undo, setUndo] = useState<{ entryId: string; n: number } | null>(null);
  const done = () => { setAsking(false); setUndo(null); setAdj({}); reload(); reloadBooks(); };
  const s = useSubmit(done);
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const name = fmtMonth(month), closed = !!info.closedThrough && month <= info.closedThrough;
  const daysInMonth = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const c = people.payroll, sdl = c.sdl && data.sdlApplies;
  const val = (id: string, k: "bonus" | "advance") => parseMoney(adj[id]?.[k] ?? "") ?? 0;
  // Same sums as the server, redone here so bonuses and advances show at once.
  const due: Payslip[] = data.due.map((d) => {
    const e = by.get(d.employeeId);
    return { ...d, ...payslip({ salary: d.salary, unpaidDays: d.unpaidDays, daysInMonth, bonus: val(d.employeeId, "bonus"), advance: val(d.employeeId, "advance"), paye: c.paye && (e?.paye ?? d.paye > 0), nssf: c.nssf && (e?.nssf ?? d.nssfEmployee > 0), wcf: c.wcf, sdl }) };
  });
  const short = due.filter((p) => p.net < 0), n = due.filter((p) => p.gross > 0).length, advances = sum(due, (p) => p.advance), net = sum(due, (p) => p.net);
  // People with no pay this month stay listed (a bonus can still be added) but are not part of the run.
  const from = accounts.find((a) => a.code === account);
  const tooMuch = advances > Math.max(0, data.owed.advances);
  const runs = [...new Map(data.paid.map((p) => [p.runId, p.entryId]))].map(([runId, entryId]) => ({ runId, entryId, rows: data.paid.filter((p) => p.runId === runId) }));
  const adjust = data.due.map((d) => ({ employeeId: d.employeeId, bonus: val(d.employeeId, "bonus"), advance: val(d.employeeId, "advance") })).filter((a) => a.bonus || a.advance);

  const field = (p: Payslip, k: "bonus" | "advance", label: string) => (
    <MoneyInput aria-label={`${label} for ${p.name}`} className="min-w-24 text-right" placeholder="0" value={adj[p.employeeId]?.[k] ?? ""} onChange={(v) => setAdj((o) => ({ ...o, [p.employeeId]: { ...o[p.employeeId], [k]: v } }))} />
  );
  const csv = () => downloadCsv(`pay-${month}.csv`, [
    ["Pay list", name, "Amounts in TZS"], [],
    ["Name", "Job", "TIN", "NSSF no", "Pay to", "Salary", "Unpaid days", "Unpaid cut", "Bonus", "Gross", "NSSF employee", "Taxable", "PAYE", "Advance recovered", "Take home", "NSSF employer", "WCF", "SDL", "Cost to business", "State"],
    ...([[data.paid, "Paid"], [due, "Not paid"]] as const).flatMap(([rows, state]) => rows.map((p) => {
      const e = by.get(p.employeeId);
      return [p.name, e?.job, e?.tin, e?.nssfNo, e?.payTo, p.salary, p.unpaidDays, p.cut, p.bonus, p.gross, p.nssfEmployee, p.taxable, p.paye, p.advance, p.net, p.nssfEmployer, p.wcf, p.sdl, cost(p), state];
    })),
  ]);

  return (
    <div className={cx("space-y-5", loading && "opacity-60")} aria-busy={loading}>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-xl">
            <h2 className="text-lg font-semibold">To pay for {name}</h2>
            <p className="text-sm text-signal">Nothing is posted until you pay. {c.sdl ? (data.sdlApplies ? `SDL applies: ${data.headcount} people are employed.` : `No SDL: it starts at ${STATUTORY.sdlHeadcount} people, ${data.headcount} employed.`) : "SDL is switched off."}{[!c.paye && " PAYE", !c.nssf && " NSSF", !c.wcf && " WCF"].filter(Boolean).length > 0 && ` Also switched off:${[!c.paye && " PAYE", !c.nssf && " NSSF", !c.wcf && " WCF"].filter(Boolean).join(",")}.`}</p>
          </div>
          <Button disabled={due.length + data.paid.length === 0} onClick={csv}>Export CSV</Button>
        </div>
        {due.length === 0 ? <Empty>{data.paid.length ? `Everyone is paid for ${name}.` : `No one to pay for ${name}.`}</Empty> : (
          <>
            <Table caption={`Pay due for ${name}`} head={<><Th>Name</Th><Th right>Salary</Th><Th right>Bonus</Th><Th right>Gross</Th><Th right>NSSF</Th><Th right>PAYE</Th><Th right>Advance taken back</Th><Th right>Take home</Th><Th right>Cost to business</Th></>}>
              {due.map((p) => (
                <tr key={p.employeeId}>
                  <Td className="min-w-32 font-medium">{p.name}</Td><Td right><Salary p={p} /></Td><Td right>{field(p, "bonus", "Bonus")}</Td><Td right>{num(p.gross)}</Td><Td right>{num(p.nssfEmployee)}</Td><Td right>{num(p.paye)}</Td>
                  <Td right>{field(p, "advance", "Advance taken back")}</Td><Td right strong className={p.net < 0 ? "text-crit" : undefined}>{num(p.net)}</Td><Td right>{num(cost(p))}</Td>
                </tr>
              ))}
              <tr>
                <Td strong>Total</Td><Td right strong>{num(sum(due, (p) => p.salary))}</Td><Td right strong>{num(sum(due, (p) => p.bonus))}</Td><Td right strong>{num(sum(due, (p) => p.gross))}</Td><Td right strong>{num(sum(due, (p) => p.nssfEmployee))}</Td><Td right strong>{num(sum(due, (p) => p.paye))}</Td>
                <Td right strong>{num(advances)}</Td><Td right strong>{num(net)}</Td><Td right strong>{num(sum(due, cost))}</Td>
              </tr>
            </Table>
            <p className="text-sm text-signal">On top of gross pay the business pays NSSF {plain(sum(due, (p) => p.nssfEmployer))}, WCF {plain(sum(due, (p) => p.wcf))} and SDL {plain(sum(due, (p) => p.sdl))}.</p>
            {short.length > 0 && <Notice tone="crit">The advance is more than {short.map((p) => p.name).join(", ")} will take home. Take back less this month.</Notice>}
            {tooMuch && <Notice>Advances taken back come to {formatTzs(advances)}, but the books show {formatTzs(Math.max(0, data.owed.advances))} advanced to staff.</Notice>}
            {closed ? <Notice>{name} is closed, so it cannot be paid here. Reopen it in <Link href="/month-end" className="underline">Month end</Link> first.</Notice> : (
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-full sm:w-72"><Field label="Pay from">{(id) => <Select id={id} value={account} onChange={(e) => setAccount(e.target.value)}>{accounts.map((a) => <option key={a.code} value={a.code}>{a.name} ({plain(a.balance)})</option>)}</Select>}</Field></div>
                <Button variant="primary" disabled={n === 0 || short.length > 0 || loading || !from} onClick={() => { s.setError(null); setAsking(true); }}>Pay {n} {n === 1 ? "person" : "people"}, {formatTzs(net)}</Button>
              </div>
            )}
          </>
        )}
      </Card>

      {runs.length > 0 && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Paid for {name}</h2><Button onClick={() => onPrint(data.paid)}>Print payslips</Button></div>
          {runs.map((r) => (
            <div key={r.runId} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-signal">{r.rows.length} {r.rows.length === 1 ? "person" : "people"}, {formatTzs(sum(r.rows, (p) => p.net))} paid out</p>
                {!closed && <Button small variant="ghost" aria-label={`Undo this pay run of ${r.rows.length}`} onClick={() => setUndo({ entryId: r.entryId, n: r.rows.length })}>Undo this run</Button>}
              </div>
              <Table caption={`Paid for ${name}`} head={<><Th>Name</Th><Th right>Salary</Th><Th right>Bonus</Th><Th right>Gross</Th><Th right>NSSF</Th><Th right>PAYE</Th><Th right>Advance taken back</Th><Th right>Take home</Th><Th right>Cost to business</Th><Th><span className="sr-only">Payslip</span></Th></>}>
                {r.rows.map((p) => (
                  <tr key={p.employeeId}>
                    <Td className="min-w-32 font-medium">{p.name}</Td><Td right><Salary p={p} /></Td><Td right>{num(p.bonus)}</Td><Td right>{num(p.gross)}</Td><Td right>{num(p.nssfEmployee)}</Td><Td right>{num(p.paye)}</Td><Td right>{num(p.advance)}</Td><Td right strong>{num(p.net)}</Td><Td right>{num(cost(p))}</Td>
                    <Td right><Button small variant="ghost" aria-label={`Payslip for ${p.name}`} onClick={() => onPrint([p])}>Payslip</Button></Td>
                  </tr>
                ))}
              </Table>
            </div>
          ))}
          <p className="text-sm">Altogether: take home <strong className="tnum">{formatTzs(data.paidTotals.net)}</strong>, cost to the business <strong className="tnum">{formatTzs(data.paidTotals.employerCost)}</strong></p>
        </Card>
      )}

      <Card className="space-y-3">
        <div><h2 className="text-lg font-semibold">Still to hand over</h2><p className="text-sm text-signal">What the books show owed now, for every month together. Not only {name}.</p></div>
        <dl className="max-w-xl divide-y divide-line text-sm">
          {([["PAYE, to the TRA", data.owed.paye], ["SDL, to the TRA", data.owed.sdl], ["NSSF", data.owed.nssf], ["WCF", data.owed.wcf], ["Advances staff still owe the business", data.owed.advances]] as const).map(([l, n]) => (
            <div key={l} className="flex justify-between gap-4 py-2"><dt>{l}</dt><dd className="tnum font-medium">{num(n)}</dd></div>
          ))}
        </dl>
        <Link href="/money" className="inline-flex min-h-11 items-center rounded-xl border border-line bg-raised px-4 text-sm hover:border-teal">Record payment</Link>
      </Card>

      {asking && (
        <Modal title={`Pay ${name}`} onClose={() => setAsking(false)} sticky={s.busy}>
          <FormShell action={`Pay ${formatTzs(net)}`} busy={s.busy} error={s.error} onCancel={() => setAsking(false)} onSubmit={() => s.submit("/books/payroll", { id: s.id, month, account, adjust })}>
            <p className="text-sm">{n} {n === 1 ? "person" : "people"} will be recorded as paid {formatTzs(net)} from {from?.name}. Cost to the business {formatTzs(sum(due, cost))}.</p>
            <p className="text-sm text-signal">This records the payment; send the money yourself. It is dated {month < info.today.slice(0, 7) ? `the last day of ${name}` : "today"}.</p>
            {from && from.balance < net && <Notice>{from.name} holds {formatTzs(from.balance)} in the books, less than this payment.</Notice>}
            {month === info.today.slice(0, 7) && <Notice>{name} is not over. Time off or a leaver recorded later this month will not change this pay.</Notice>}
          </FormShell>
        </Modal>
      )}
      {undo && <UndoEntry entryId={undo.entryId} title="Undo this pay run" onClose={() => setUndo(null)} onDone={done} message={`The payment of ${undo.n} ${undo.n === 1 ? "person" : "people"} for ${name} is taken back out of the books and they become due again. Money already sent is not called back.`} />}
    </div>
  );
}
