"use client";
import { useEffect, useRef, useState } from "react";
import { ABSENCE_KINDS } from "@/lib/books";
import { api, eatDate, errMsg, fmtTime } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import type { MyWork } from "@/lib/work";
import { fmtDay, fmtMonth, FormShell, Tabs, useSubmit } from "./books/bits";
import { Slip } from "./books/payslip";
import { Button, Card, Empty, ErrorState, Field, Input, Loading, Notice, Select } from "./ui";
import { useApi } from "./use-api";
import { LeaveDetails, ShiftTime } from "./work-bits";

const tabs = [["work", "Shifts & clock"], ["pay", "Pay"], ["leave", "Leave"], ["contact", "Contact"]] as const;
type Data = (MyWork | { linked: false; backOffice: boolean }) & { remainingMs: number };

export function MyWorkPage() {
  const { data, error, reload } = useApi<Data>("/my-work");
  const [signOutError, setSignOutError] = useState("");
  useEffect(() => {
    if (!data) return;
    const lock = setTimeout(() => window.location.replace("/login?next=/my-work"), data.remainingMs);
    const restore = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener("pageshow", restore);
    window.addEventListener("focus", reload);
    return () => {
      clearTimeout(lock);
      window.removeEventListener("focus", reload);
      window.removeEventListener("pageshow", restore);
    };
  }, [data, reload]);
  async function logout() {
    try { await api("/auth/logout", { method: "POST" }); window.location.replace("/login"); }
    catch (e) { setSignOutError(errMsg(e)); }
  }
  return <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
    <header className="no-print flex items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold">My work</h1>
      <div className="flex items-center gap-3">
        <a href="/pos" className="text-sm text-teal-hi underline">Orders and payments</a>
        {data?.backOffice && <a href="/home" className="text-sm text-teal-hi underline">Back office</a>}
        <Button small onClick={logout}>Sign out</Button>
      </div>
    </header>
    {signOutError && <Notice tone="crit">{signOutError}</Notice>}
    {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Loading /> : !data.linked ?
      <Notice>Ask your manager to link your individual login in People &amp; pay.</Notice> :
      <Workspace key={data.business + data.person.name} data={data} reload={reload} />}
  </main>;
}

function Workspace({ data, reload }: { data: MyWork; reload: () => void }) {
  const [tab, setTab] = useState<typeof tabs[number][0]>("work");
  const [saved, setSaved] = useState(false);
  const [month, setMonth] = useState("");
  const paper = useRef<HTMLDivElement>(null);
  const slip = data.slips.find(s => s.month === month);
  const clock = useSubmit(reload);
  const open = data.attendance.open;
  function download() {
    if (!paper.current) return;
    const url = URL.createObjectURL(new Blob([paper.current.innerText], { type: "text/plain;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: "payslip-" + month + ".txt" });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  if (slip) return <>
    <div className="no-print flex flex-wrap gap-2">
      <Button variant="primary" onClick={() => window.print()}>Print or save PDF</Button>
      <Button onClick={download}>Download text</Button>
      <Button onClick={() => setMonth("")}>Back to pay</Button>
    </div>
    <div ref={paper}><Slip s={slip} b={{ name: data.business }} /></div>
  </>;
  return <>
    <div className="flex items-center justify-between">
      <div><p className="font-semibold">{data.person.name}</p><p className="text-sm text-signal">{[data.person.job, data.business].filter(Boolean).join(" · ")}</p></div>
      <Button small variant="ghost" onClick={reload}>Refresh</Button>
    </div>
    <Tabs tabs={tabs} value={tab} onChange={t => { setTab(t); setSaved(false); }} />
    {tab === "work" && <>
      <Card className="space-y-3">
        <p className="text-sm text-signal">{fmtDay(data.today)} · East Africa Time</p>
        <h2 className="text-xl font-semibold">{open ? "Clocked in at " + fmtTime(open.inAt) : "Clocked out"}</h2>
        {clock.error && <Notice tone="crit">{clock.error}</Notice>}
        <Button className="w-full" variant="primary" busy={clock.busy}
          onClick={() => clock.submit("/attendance/clock", { action: open ? "out" : "in", id: clock.id })}>
          {open ? "Clock out" : "Clock in"}
        </Button>
        {data.attendance.today.map(r => <p key={r.id} className="tnum text-sm">{fmtTime(r.inAt)} – {r.outAt ? fmtTime(r.outAt) : "In progress"}</p>)}
      </Card>
      <Card><h2 className="mb-2 font-semibold">Today and upcoming shifts</h2>
        {!data.shifts.length && <Empty>No shifts assigned.</Empty>}
        {data.shifts.map(s => <div key={s.id} className="border-t border-line py-3"><ShiftTime shift={s} /></div>)}
      </Card>
    </>}
    {tab === "pay" && <Card>
      <h2 className="font-semibold">{fmtMonth(data.today.slice(0, 7))}</h2>
      <p className="mt-1 mb-5 text-teal-hi">{{ paid: "Paid in payroll", pending: "Payment pending", nothing_due: "No pay due" }[data.status]}</p>
      <h2 className="mb-2 font-semibold">Payslips</h2>
      {!data.slips.length && <Empty>When payroll records a payment, your payslip will appear here.</Empty>}
      {data.slips.map(s => <div key={s.month} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-3">
        <div><p>{fmtMonth(s.month)} · {formatTzs(s.net)}</p><p className="text-sm text-signal">Recorded {fmtDay(eatDate(s.paidAt))}</p></div>
        <Button small onClick={() => setMonth(s.month)}>View payslip</Button>
      </div>)}
    </Card>}
    {tab === "leave" && <LeavePanel data={data} reload={reload} />}
    {tab === "contact" && <>
      {saved && <Notice tone="teal">Contact details saved.</Notice>}
      <Contact key={JSON.stringify(data.person)} data={data} reload={() => { setSaved(true); reload(); }} />
    </>}
  </>;
}

function LeavePanel({ data, reload }: { data: MyWork; reload: () => void }) {
  const [form, setForm] = useState(false);
  const [fromDate, setFrom] = useState(data.today);
  const [toDate, setTo] = useState(data.today);
  const [kind, setKind] = useState("annual");
  const [note, setNote] = useState("");
  const s = useSubmit(() => { setForm(false); setNote(""); reload(); });
  return <Card className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">My requests</h2>
      {!form && <Button variant="primary" onClick={() => setForm(true)}>Request leave</Button>}</div>
    {form && <FormShell {...s} action="Submit request" onCancel={() => setForm(false)}
      onSubmit={() => s.submit("/my-work/leave", { fromDate, toDate, note, kind })}>
      <Field label="Leave type">{id => <Select id={id} value={kind} onChange={e => setKind(e.target.value)}>
        {ABSENCE_KINDS.map(k => <option key={k} value={k}>{k}</option>)}</Select>}</Field>
      <Field label="First day">{id => <Input id={id} type="date" required value={fromDate} onChange={e => { setFrom(e.target.value); if (toDate < e.target.value) setTo(e.target.value); }} />}</Field>
      <Field label="Last day">{id => <Input id={id} type="date" required min={fromDate} value={toDate} onChange={e => setTo(e.target.value)} />}</Field>
      <Field label="Note to manager (optional)">{id => <Input id={id} value={note} maxLength={200} onChange={e => setNote(e.target.value)} />}</Field>
    </FormShell>}
    {!form && !data.leave.length && <Empty>No leave requests yet.</Empty>}
    {data.leave.map(r => <div key={r.id} className="border-t border-line pt-3"><LeaveDetails leave={r} /></div>)}
  </Card>;
}

function Contact({ data, reload }: { data: MyWork; reload: () => void }) {
  const [phone, setPhone] = useState(data.person.phone ?? "");
  const [email, setEmail] = useState(data.person.email ?? "");
  const s = useSubmit(reload);
  return <Card className="space-y-4">
    <h2 className="font-semibold">Contact details</h2>
    <p className="text-sm text-signal">These details appear in People &amp; pay. They do not change where your salary is paid.</p>
    <FormShell {...s} action="Save contact details" onSubmit={() => s.submit("/my-work", { phone, email: email.trim() }, "PATCH")}>
      <Field label="Phone">{id => <Input id={id} type="tel" value={phone} maxLength={30} onChange={e => setPhone(e.target.value)} />}</Field>
      <Field label="Email">{id => <Input id={id} type="email" value={email} maxLength={254} onChange={e => setEmail(e.target.value)} />}</Field>
    </FormShell>
  </Card>;
}
