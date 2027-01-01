"use client";
import { useState } from "react";
import { eatDate, eatStamp } from "@/lib/client";
import type { Schedule, Shift } from "@/lib/work";
import { FormShell, SwitchRow, Tabs, useSubmit } from "./books/bits";
import { Button, Confirm, Empty, ErrorState, Field, Input, Loading, Modal, PageHeader, Select } from "./ui";
import { useApi } from "./use-api";
import { LeaveDetails, ShiftTime } from "./work-bits";

type Request = Schedule["leave"][number];
export function SchedulePage() {
  const { data, error, reload } = useApi<Schedule>("/schedule");
  const [tab, setTab] = useState<"shifts" | "leave">("shifts");
  const [shift, setShift] = useState<Shift | "new" | null>(null);
  const [remove, setRemove] = useState<Shift | null>(null);
  const [review, setReview] = useState<Request | null>(null);
  const s = useSubmit(() => { setRemove(null); reload(); });
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const names = new Map(data.people.map(e => [e.id, e.name]));
  const pending = data.leave.filter(r => r.status === "pending").length;
  return <>
    <PageHeader title="Shifts & leave" sub="All times are East Africa Time" actions={<>
      <Button onClick={reload}>Refresh</Button>
      <Button disabled={!data.people.length} variant="primary" onClick={() => setShift("new")}>Add shift</Button>
    </>} />
    <Tabs tabs={[["shifts", "Today and upcoming"], ["leave", "Leave requests (" + pending + " pending)"]]} value={tab} onChange={setTab} />
    <div className="mt-5">
      {tab === "shifts" ? !data.shifts.length ? <Empty>{data.people.length ? "No shifts scheduled." : "Add employees and link their individual logins in People & pay."}</Empty> : <div className="card divide-y divide-line">
        {data.shifts.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
          <div className="min-w-0"><p className="font-medium">{names.get(r.employeeId)}</p><ShiftTime shift={r} /></div>
          <div className="-mx-3 flex">
            <Button small variant="ghost" onClick={() => setShift(r)}>Edit</Button>
            <Button small variant="ghost" onClick={() => { s.setError(null); setRemove(r); }}>Remove</Button>
          </div>
        </div>)}
      </div> : !data.leave.length ? <Empty>No leave requests.</Empty> : <div className="card divide-y divide-line">
        {data.leave.map(r => <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
          <div className="min-w-0"><p className="font-medium">{names.get(r.employeeId)}</p><LeaveDetails leave={r} /></div>
          {r.status === "pending" && (r.mine ? <span className="text-sm text-signal">Needs another manager</span> :
            <Button onClick={() => setReview(r)}>Review</Button>)}
        </div>)}
      </div>}
    </div>
    {shift && <ShiftForm people={data.people} shift={shift === "new" ? undefined : shift}
      close={() => setShift(null)} done={() => { setShift(null); reload(); setTab("shifts"); }} />}
    {remove && <Confirm title="Remove shift" message={"Remove this shift for " + names.get(remove.employeeId) + "?"} action="Remove"
      busy={s.busy} error={s.error} onClose={() => setRemove(null)} onConfirm={() => s.submit("/schedule/shifts/" + remove.id, {}, "DELETE")} />}
    {review && <Review request={review} name={names.get(review.employeeId)!} close={() => setReview(null)} done={() => { setReview(null); reload(); }} />}
  </>;
}

function ShiftForm({ people, shift, close, done }: { people: Schedule["people"]; shift?: Shift; close: () => void; done: () => void }) {
  const s = useSubmit(done);
  const [employeeId, setPerson] = useState(shift?.employeeId ?? people[0].id);
  const [start, setStart] = useState(() => shift ? eatStamp(shift.startsAt).replace(" ", "T") : eatDate(Date.now()) + "T08:00");
  const [end, setEnd] = useState(() => shift ? eatStamp(shift.endsAt).replace(" ", "T") : eatDate(Date.now()) + "T17:00");
  const [note, setNote] = useState(shift?.note ?? "");
  const ms = (stamp: string) => Date.parse(stamp + "+03:00");
  return <Modal title={shift ? "Edit shift" : "Add shift"} onClose={close}>
    <FormShell {...s} onCancel={close} action="Save shift" onSubmit={() =>
      s.submit("/schedule/shifts/" + (shift?.id ?? s.id), { employeeId, startsAt: ms(start), endsAt: ms(end), note }, "PUT")}>
      <Field label="Employee">{id => <Select id={id} value={employeeId} onChange={e => setPerson(e.target.value)}>
        {people.map(p => <option key={p.id} value={p.id}>{p.name}{!p.linked && " (no login)"}</option>)}
      </Select>}</Field>
      <Field label="Starts (EAT)">{id => <Input id={id} type="datetime-local" required value={start} onChange={e => {
        const next = e.target.value;
        if (start.slice(0, 10) === end.slice(0, 10) && next) setEnd(next.slice(0, 10) + end.slice(10));
        setStart(next);
      }} />}</Field>
      <Field label="Ends (EAT)">{id => <Input id={id} type="datetime-local" required value={end} onChange={e => setEnd(e.target.value)} />}</Field>
      <Field label="Note for employee">{id => <Input id={id} value={note} maxLength={200} onChange={e => setNote(e.target.value)} />}</Field>
    </FormShell>
  </Modal>;
}

function Review({ request, name, close, done }: { request: Request; name: string; close: () => void; done: () => void }) {
  const s = useSubmit(done);
  const [paid, setPaid] = useState(request.kind !== "unpaid");
  const [reply, setReply] = useState("");
  const path = "/schedule/leave/" + request.id;
  return <Modal title={"Review leave · " + name} onClose={close}>
    <FormShell {...s} action={paid ? "Approve paid leave" : "Approve unpaid leave"} onCancel={close}
      onSubmit={() => s.submit(path, { status: "approved", paid, reply })}>
      <LeaveDetails leave={request} />
      {request.kind !== "unpaid" && <SwitchRow label="Paid as normal" checked={paid} onChange={setPaid} />}
      <p className="text-sm text-signal">Approval creates an absence in People &amp; pay. Unpaid days reduce payroll.</p>
      <Field label="Reply to employee (optional)">{id => <Input id={id} maxLength={200} value={reply} onChange={e => setReply(e.target.value)} />}</Field>
      <Button disabled={s.busy} onClick={() => s.submit(path, { status: "declined", reply })}>Decline request</Button>
    </FormShell>
  </Modal>;
}
