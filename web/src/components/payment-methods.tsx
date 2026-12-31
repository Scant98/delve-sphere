"use client";
// Settings: the ways customers can pay. Rename any of them, add your own, switch off what you do not take.
import { useState, type FormEvent } from "react";
import { api, errMsg, uuid } from "@/lib/client";
import { METHOD_LABEL } from "@/lib/money";
import { allMethods, currentMethods, isStandard, methodName } from "@/lib/pay-methods";
import type { Business, PayMethod } from "@/lib/types";
import { Button, Card, Confirm, Field, Input, Modal, Notice, Toggle } from "./ui";

const path = (id: string) => `/business/payment-methods/${id}`;

/** Every change is saved at once; the page and the tills follow from the change stream. */
export function PaymentMethods({ b }: { b: Business }) {
  const [busy, setBusy] = useState<string | null>(null), [err, setErr] = useState<string | null>(null), [edit, setEdit] = useState<PayMethod | "new" | null>(null);
  const list = currentMethods(b), on = list.filter((m) => m.on).length;
  async function toggle(m: PayMethod, v: boolean) {
    setBusy(m.id); setErr(null);
    try { await api(path(m.id), { method: "PUT", body: { on: v } }); }
    catch (e) { setErr(errMsg(e)); }
    setBusy(null);
  }
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-72">
          <h2 className="text-lg font-semibold">Payment methods</h2>
          <p className="text-sm text-signal">The ways customers can pay. The till offers the ones that are on, by the names you give them here.</p>
        </div>
        <Button variant="primary" onClick={() => setEdit("new")}>Add a method</Button>
      </div>
      {err && <div className="mb-3"><Notice tone="crit">{err}</Notice></div>}
      <ul className="grid gap-2 lg:grid-cols-2">
        {list.map((m) => {
          const name = methodName(b, m.id), last = m.on && on === 1;
          return (
            <li key={m.id} className="flex min-h-14 items-center gap-3 rounded-xl border border-line px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{name}</span>
                <span className="block text-xs text-signal">{last ? "At least one method must stay on" : !m.on ? "Off" : m.needsRef ? "At the till, with a transaction ID" : "At the till"}</span>
              </span>
              <Button small className="min-h-11" onClick={() => setEdit(m)} aria-label={`Edit ${name}`}>Edit</Button>
              <Toggle checked={m.on} disabled={busy !== null || last} onChange={(v) => toggle(m, v)} label={name} />
            </li>
          );
        })}
      </ul>
      {edit && <MethodForm b={b} m={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function MethodForm({ b, m, onClose }: { b: Business; m?: PayMethod; onClose: () => void }) {
  const [id] = useState(() => m?.id ?? uuid()), standard = isStandard(id);
  const [name, setName] = useState(m ? methodName(b, m.id) : ""), [needsRef, setNeedsRef] = useState(m?.needsRef ?? true);
  const [error, setError] = useState<string>(), [formErr, setFormErr] = useState<string | null>(null), [busy, setBusy] = useState(false), [removing, setRemoving] = useState(false);

  async function send(method: "PUT" | "DELETE", body?: unknown, to = id) {
    setBusy(true); setFormErr(null);
    try { await api(path(to), { method, body }); onClose(); }
    catch (e) { setFormErr(errMsg(e)); setBusy(false); }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() && !standard) return setError("Write the name");
    setError(undefined);
    // Adding a name that was removed brings that method back, with its account and any payment a till is still holding for it.
    const back = m ? undefined : allMethods(b).find((x) => x.removed && x.name?.toLowerCase() === name.trim().toLowerCase());
    void send("PUT", { name: name.trim(), ...(id === "cash" ? {} : { needsRef }), ...(back ? { on: true } : {}) }, back?.id);
  }

  if (removing) return <Confirm title="Remove payment method" message={`The till stops offering “${methodName(b, id)}”. Past payments keep it on their receipts and in your reports.`} action="Remove" busy={busy} error={formErr} onConfirm={() => void send("DELETE")} onClose={() => { setRemoving(false); setFormErr(null); }} />;
  return (
    <Modal title={m ? "Edit payment method" : "Add a payment method"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        <Field label="Name" error={error} hint={standard ? `Leave it empty to go back to “${METHOD_LABEL[id]}”.` : "As the cashier and the receipt should show it, e.g. CRDB Lipa or Bank transfer."}>
          {(f, d) => <Input id={f} aria-describedby={d} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="off" />}
        </Field>
        {id === "cash" ? <p className="text-sm text-signal">Cash is the only method that gives change.</p> : (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
            <span className="text-sm"><span className="block font-medium">Ask for the transaction ID</span><span className="block text-xs text-signal">The cashier must type it before the payment is accepted.</span></span>
            <Toggle checked={needsRef} onChange={setNeedsRef} label="Ask for the transaction ID" />
          </div>
        )}
        {!m && <p className="text-xs text-signal">Do you sell with the Android app? Update it to 0.5.0 on every device first. Older versions cannot take payments this way, and show them as Card.</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" busy={busy}>{m ? "Save" : "Add"}</Button><Button onClick={onClose}>Cancel</Button>
          {m && !standard && <Button variant="ghost" className="ml-auto text-crit" onClick={() => setRemoving(true)}>Remove</Button>}
        </div>
      </form>
    </Modal>
  );
}
