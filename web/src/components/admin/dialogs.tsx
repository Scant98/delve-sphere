"use client";
import { useState, type FormEvent } from "react";
import { api, eatDate, eatStamp, errMsg, uuid } from "@/lib/client";
import { METHOD_LABEL } from "@/lib/money";
import { PAYMENT_METHODS, type Vertical } from "@/lib/types";
import { Button, Confirm, cx, Field, Input, Loading, Modal, Notice, Select } from "../ui";
import { addMonths, endOfDay, lapsed, lastPaidDay, periodStart, type Business, type Detail, type Handoff, type StaffRow } from "./account";
import { usePoll } from "./frame";

export type AccessAction = { kind: "pay" | "stop" | "start" | "date"; b: Business };
interface Done { onClose: () => void; onDone: (note: string) => void }

/** Shut down, turn on, take a payment, or move the date. One place, used by the list and by the business page. */
export function AccessDialog({ action: { kind, b }, now, ...done }: { action: AccessAction; now: number } & Done) {
  // Switching on a business whose date has passed would stop it again at once: ask for the payment instead.
  if (kind === "pay" || (kind === "start" && lapsed(b, now))) return <RecordPayment b={b} now={now} turnOn={kind === "start"} {...done} />;
  if (kind === "date") return <ChangeDate b={b} now={now} {...done} />;
  return <Switch b={b} stop={kind === "stop"} {...done} />;
}

function Switch({ b, stop, onClose, onDone }: { b: Business; stop: boolean } & Done) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string>();
  async function go() {
    setBusy(true); setError(undefined);
    try { await api(`/admin/businesses/${b.id}`, { method: "PATCH", body: { suspended: stop } }); onDone(stop ? `${b.name} is shut down.` : `${b.name} is on again.`); }
    catch (e) { setError(errMsg(e)); setBusy(false); }
  }
  if (stop) return <Confirm title={`Shut down ${b.name}?`} action="Shut down" busy={busy} error={error} onConfirm={go} onClose={onClose}
    message="Nobody at this business can sign in or sell until you turn it on again. Nothing is deleted. A phone that is offline stops when it next connects." />;
  return (
    <Modal title={`Turn on ${b.name}?`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-signal">Staff can use the system again straight away, with the same logins and data.</p>
        {error && <Notice tone="crit">{error}</Notice>}
        <div className="flex gap-2"><Button variant="primary" busy={busy} onClick={go}>Turn on</Button><Button onClick={onClose}>Cancel</Button></div>
      </div>
    </Modal>
  );
}

function RecordPayment({ b, now, turnOn, onClose, onDone }: { b: Business; now: number; turnOn: boolean } & Done) {
  const start = periodStart(b, now), today = eatDate(now);
  const [id] = useState(uuid);   // the same id on a retry, so one payment is never recorded twice
  const [amount, setAmount] = useState(""), [date, setDate] = useState(() => addMonths(start, 1)), [note, setNote] = useState(""), [resume, setResume] = useState(turnOn);
  const [errors, setErrors] = useState<{ amount?: string; date?: string; form?: string }>({}), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(amount), er = { amount: n > 0 ? undefined : "Enter the amount paid", date: date >= today ? undefined : "Choose today or a later date" };
    setErrors(er);
    if (er.amount || er.date) return;
    setBusy(true);
    try {
      await api(`/admin/businesses/${b.id}/payments`, { method: "POST", body: { id, amount: n, paidUntil: endOfDay(date), note: note.trim(), resume: b.suspended && resume } });
      onDone(`Payment recorded for ${b.name}.`);
    } catch (x) { setErrors({ form: errMsg(x) }); setBusy(false); }
  }
  return (
    <Modal title={`Record payment from ${b.name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate autoComplete="off" className="space-y-4">
        {b.blocked && !b.suspended && <Notice>The system stopped because the paid period ended. It starts again when you save.</Notice>}
        {errors.form && <Notice tone="crit">{errors.form}</Notice>}
        <Field label="Amount paid (TZS)" error={errors.amount}>{(i, d) => <Input id={i} aria-describedby={d} inputMode="numeric" className="tnum" value={amount && Number(amount).toLocaleString("en-US")} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 9))} />}</Field>
        <div className="space-y-2">
          <Field label="Paid until" error={errors.date} hint="The system works to the end of this day, plus one more day.">{(i, d) => <Input id={i} aria-describedby={d} type="date" min={today} max="2099-12-31" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <div className="grid grid-cols-4 gap-2" role="group" aria-label="Paid for">
            {[1, 3, 6, 12].map((n) => { const to = addMonths(start, n); return <button key={n} type="button" aria-pressed={date === to} onClick={() => setDate(to)} className={cx("min-h-11 rounded-xl border text-sm", date === to ? "border-teal bg-teal/15 text-teal-hi" : "border-line text-signal hover:border-teal hover:text-mist")}>{n === 12 ? "1 year" : `${n} month${n > 1 ? "s" : ""}`}</button>; })}
          </div>
        </div>
        <Field label="Reference or note (optional)" hint="For example the M-Pesa reference.">{(i, d) => <Input id={i} aria-describedby={d} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />}</Field>
        {b.suspended && <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={resume} onChange={(e) => setResume(e.target.checked)} className="size-5 accent-teal" /> Turn the system on again</label>}
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Record payment</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}

function ChangeDate({ b, now, onClose, onDone }: { b: Business; now: number } & Done) {
  const today = eatDate(now), before = b.expiresAt === null ? "" : lastPaidDay(b.expiresAt);
  const [date, setDate] = useState(before), [mode, setMode] = useState(b.mode), [error, setError] = useState<string>(), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (date && date !== before && date < today) return setError("Choose today or a later date. To stop the system now, use Shut down.");
    const body = { ...(date !== before && { expiresAt: date ? endOfDay(date) : null }), ...(mode !== b.mode && { mode }) };
    if (!Object.keys(body).length) return onClose();
    setBusy(true); setError(undefined);
    try { await api(`/admin/businesses/${b.id}`, { method: "PATCH", body }); onDone("Plan updated."); }
    catch (x) { setError(errMsg(x)); setBusy(false); }
  }
  return (
    <Modal title="Change plan" onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-sm text-signal">Moves the date without recording money, for a trial or extra time.</p>
        <Field label="Paid until" error={error} hint="Leave empty for no end date. The system then never stops by itself.">{(i, d) => <Input id={i} aria-describedby={d} type="date" max="2099-12-31" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label="Account">{(i) => <Select id={i} value={mode} onChange={(e) => setMode(e.target.value as Business["mode"])}><option value="live">Customer</option><option value="demo">Demo</option></Select>}</Field>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Save</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}

export function NewBusiness({ now, onClose, onCreated, onOpen }: { now: number; onClose: () => void; onCreated: () => void; onOpen: (id: string) => void }) {
  const today = eatDate(now);
  const [f, setF] = useState({ name: "", vertical: "restaurant" as Vertical, ownerName: "", username: "owner", mode: "live", date: addMonths(today, 1), sample: false });
  const [errors, setErrors] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<{ id: string; handoff: Handoff }>();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.name.trim()) er.name = "Enter the business name";
    if (!f.ownerName.trim()) er.ownerName = "Enter the owner's name";
    if (!/^[a-z0-9._-]{3,32}$/i.test(f.username.trim())) er.username = "Use 3 to 32 letters, digits, dots, dashes or underscores";
    if (f.date && f.date < today) er.date = "Choose today or a later date";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await api<{ business: { id: string }; handoff: Handoff }>("/admin/businesses", { method: "POST", body: {
        name: f.name.trim(), vertical: f.vertical, owner: { name: f.ownerName.trim(), username: f.username.trim().toLowerCase() },
        mode: f.mode, expiresAt: f.date ? endOfDay(f.date) : null, sampleData: f.sample } });
      setCreated({ id: r.business.id, handoff: r.handoff }); onCreated();
    } catch (x) { setErrors({ form: errMsg(x) }); }
    setBusy(false);
  }
  // Sticky once created: the activation key is shown once, so a stray click must not close it.
  if (created) return <Modal title={`${f.name.trim()} is ready`} onClose={onClose} sticky><HandoffView data={created.handoff} actions={<><Button variant="primary" onClick={() => onOpen(created.id)}>Open business</Button><Button onClick={onClose}>Done</Button></>} /></Modal>;
  return (
    <Modal title="Add business" onClose={onClose} wide>
      <form onSubmit={submit} noValidate autoComplete="off" className="space-y-4">
        {errors.form && <Notice tone="crit">{errors.form}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name" error={errors.name}>{(id, d) => <Input id={id} aria-describedby={d} value={f.name} onChange={(e) => set("name", e.target.value)} maxLength={100} />}</Field>
          <Field label="Type">{(id) => <Select id={id} value={f.vertical} onChange={(e) => set("vertical", e.target.value as Vertical)}><option value="restaurant">Restaurant: tables, waiters, kitchen</option><option value="retail">Shop: counter only</option></Select>}</Field>
          <Field label="Owner's name" error={errors.ownerName}>{(id, d) => <Input id={id} aria-describedby={d} value={f.ownerName} onChange={(e) => set("ownerName", e.target.value)} maxLength={60} />}</Field>
          <Field label="Owner's username" error={errors.username}>{(id, d) => <Input id={id} aria-describedby={d} value={f.username} onChange={(e) => set("username", e.target.value)} autoCapitalize="none" spellCheck={false} />}</Field>
          <Field label="Account">{(id) => <Select id={id} value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value, sample: e.target.value === "demo" })}><option value="live">Customer</option><option value="demo">Demo</option></Select>}</Field>
          <Field label="System works until" error={errors.date} hint="Then it stops unless you record a payment. Empty means no end date.">{(id, d) => <Input id={id} aria-describedby={d} type="date" min={today} max="2099-12-31" value={f.date} onChange={(e) => set("date", e.target.value)} />}</Field>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={f.sample} onChange={(e) => set("sample", e.target.checked)} className="size-5 accent-teal" /> Add a sample menu{f.vertical === "restaurant" ? " and tables" : ""}</label>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Add business</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}

export function HandoffView({ data, actions }: { data: Handoff; actions: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-signal">Give these to the owner privately. They open the activation page and choose a PIN. The key works once, until {eatStamp(data.expiresAt)}, and is not shown again.</p>
      <dl className="space-y-3 rounded-xl border border-line p-4 select-text">
        {[["Activation page", data.appUrl], ["Business code", data.businessCode], ["Username", data.username], ["Activation key", data.credential], ["Server address for Android", data.serverUrl]].map(([label, value]) => (
          <div key={label}><dt className="text-sm text-signal">{label}</dt><dd className="font-mono break-all select-all" data-testid={label === "Business code" ? "business-code" : undefined}>{value}</dd></div>
        ))}
      </dl>
      <div className="flex gap-2">{actions}</div>
    </div>
  );
}

export function ReplaceKey({ businessId, onClose }: { businessId: string; onClose: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string>(), [handoff, setHandoff] = useState<Handoff>();
  async function go() {
    setBusy(true); setError(undefined);
    try { setHandoff(await api<Handoff>(`/admin/businesses/${businessId}/handoff`, { method: "POST" })); } catch (e) { setError(errMsg(e)); }
    setBusy(false);
  }
  if (handoff) return <Modal title="New activation key" onClose={onClose} sticky><HandoffView data={handoff} actions={<Button variant="primary" onClick={onClose}>Done</Button>} /></Modal>;
  return <Confirm title="Make a new activation key?" message="The old key stops working at once." action="Make new key" busy={busy} error={error} onConfirm={go} onClose={onClose} />;
}

export function ResetPin({ businessId, staff, onClose, onDone }: { businessId: string; staff: StaffRow } & Done) {
  const [pin, setPin] = useState(""), [err, setErr] = useState<string>(), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4,8}$/.test(pin)) return setErr("The PIN must be 4 to 8 digits");
    setBusy(true); setErr(undefined);
    try { await api(`/admin/businesses/${businessId}/staff/${staff.id}/pin`, { method: "POST", body: { pin } }); onDone(`New PIN set for ${staff.name}. They have been signed out everywhere.`); }
    catch (x) { setErr(errMsg(x)); setBusy(false); }
  }
  return (
    <Modal title={`Reset PIN for ${staff.name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate autoComplete="off" className="space-y-4">
        <p className="text-sm text-signal">Signs @{staff.username} out on every device. Do this only when the business asks, and give them the PIN privately.</p>
        <Field label="New PIN, 4 to 8 digits" error={err}>{(id, d) => <Input id={id} aria-describedby={d} type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))} autoComplete="new-password" />}</Field>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Set new PIN</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}

export function EditBusiness({ b, onClose, onDone }: { b: Detail["business"] } & Done) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string>();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget), paymentMethods = f.getAll("method");
    if (!paymentMethods.length) return setError("Choose at least one payment method.");
    setBusy(true); setError(undefined);
    try {
      await api(`/admin/businesses/${b.id}/settings`, { method: "PATCH", body: { name: f.get("name"), phone: f.get("phone"), address: f.get("address"), tin: f.get("tin"), vatRatePercent: Number(f.get("vat")), paymentMethods } });
      onDone("Details saved.");
    } catch (x) { setError(errMsg(x)); setBusy(false); }
  }
  return (
    <Modal title="Edit details" onClose={onClose} wide>
      <form className="space-y-4" onSubmit={submit}>
        {error && <Notice tone="crit">{error}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Business name">{(id) => <Input id={id} name="name" defaultValue={b.name} required maxLength={100} />}</Field>
          <Field label="Phone">{(id) => <Input id={id} name="phone" defaultValue={b.phone} />}</Field>
          <Field label="Address">{(id) => <Input id={id} name="address" defaultValue={b.address} />}</Field>
          <Field label="TIN">{(id) => <Input id={id} name="tin" defaultValue={b.tin} />}</Field>
          <Field label="VAT rate (%)">{(id) => <Input id={id} name="vat" type="number" required min="0" max="30" defaultValue={b.vatRatePercent} />}</Field>
        </div>
        <fieldset><legend className="mb-1 text-sm font-medium">Payments the business accepts</legend><div className="grid gap-x-4 sm:grid-cols-2">
          {PAYMENT_METHODS.map((m) => <label key={m} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="method" value={m} defaultChecked={b.paymentMethods.includes(m)} className="size-5 accent-teal" /> {METHOD_LABEL[m]}</label>)}
        </div></fieldset>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Save</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}

interface Activity { audit: { at: number; action: string }[]; operations: { at: number; action: string }[]; deliveries: { pending: boolean; failed: boolean } }
export function ActivityLog({ businessId, onClose }: { businessId: string; onClose: () => void }) {
  const { data, error } = usePoll<Activity>(`/admin/businesses/${businessId}/logs`);
  return (
    <Modal title="Activity log" onClose={onClose}>
      {!data ? (error ? <Notice tone="crit">{error}</Notice> : <Loading />) : <div className="space-y-5">
        <p className="text-sm text-signal">Messages to the business&rsquo;s other systems: {data.deliveries.failed ? "some failed" : data.deliveries.pending ? "some are waiting" : "no problems"}.</p>
        {([["audit", "Access and account"], ["operations", "Changes by the business"]] as const).map(([k, title]) => (
          <section key={k}>
            <h3 className="mb-1 font-semibold">{title}</h3>
            {!data[k].length && <p className="text-sm text-signal">Nothing recorded yet.</p>}
            <ul className="divide-y divide-line text-sm">{data[k].map((x, i) => <li key={i} className="flex justify-between gap-4 py-2"><span className="first-letter:uppercase">{x.action}</span><span className="tnum shrink-0 text-signal">{eatStamp(x.at)}</span></li>)}</ul>
          </section>
        ))}
      </div>}
    </Modal>
  );
}
