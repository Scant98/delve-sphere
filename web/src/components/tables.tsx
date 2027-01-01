"use client";
import { useState, type FormEvent } from "react";
import type { Table } from "@/lib/types";
import { api, errMsg, uuid } from "@/lib/client";
import { useStore } from "./store";
import { Button, Confirm, Empty, Field, Input, Modal, Notice, PageHeader } from "./ui";

export function TablesView() {
  const s = useStore();
  const [edit, setEdit] = useState<Partial<Table> | null>(null);
  const [del, setDel] = useState<Table | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const tables = s.tables.filter((t) => t.active);

  if (s.business?.vertical === "retail") return <Empty>Tables are not used in a retail business.</Empty>;

  async function remove() {
    if (!del) return;
    setBusy(true); setErr(null);
    try { await api(`/tables/${del.id}`, { method: "DELETE" }); setDel(null); } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  }

  return (
    <>
      <PageHeader title="Tables" sub={`${tables.length} tables`} actions={<Button variant="primary" onClick={() => setEdit({ seats: 4 })}>Add table</Button>} />
      {tables.length === 0 ? <Empty>No tables yet.</Empty> : (
        <div className="card px-4 py-1 sm:px-5">
          <table className="w-full text-left">
            <thead className="border-b border-line text-sm text-signal"><tr><th scope="col" className="py-2.5 pr-3 font-medium">Name</th><th scope="col" className="px-3 py-2.5 font-medium">Zone</th><th scope="col" className="px-3 py-2.5 text-right font-medium sm:pr-12">Seats</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody className="divide-y divide-line">
              {tables.map((t) => (
                <tr key={t.id}>
                  <td className="py-1.5 pr-3 font-medium break-words">{t.name}</td>
                  <td className="px-3 py-1.5 break-words text-signal">{t.zone || "—"}</td>
                  <td className="tnum px-3 py-1.5 text-right sm:pr-12">{t.seats}</td>
                  <td className="w-px py-1.5 whitespace-nowrap">
                    <div className="-mr-3 flex justify-end">
                      <Button small variant="ghost" onClick={() => setEdit(t)}>Edit</Button>
                      <Button small variant="ghost" className="text-signal" onClick={() => setDel(t)}>Delete</Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <TableForm initial={edit} onClose={() => setEdit(null)} />}
      {del && <Confirm title="Delete table" message={`Archive table "${del.name}"? Past orders keep their history.`} action="Delete" busy={busy} error={err} onConfirm={remove} onClose={() => { setDel(null); setErr(null); }} />}
    </>
  );
}

function TableForm({ initial, onClose }: { initial: Partial<Table>; onClose: () => void }) {
  const [name, setName] = useState(initial.name ?? "");
  const [seats, setSeats] = useState(String(initial.seats ?? 4));
  const [zone, setZone] = useState(initial.zone ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!name.trim()) er.name = "Name is required";
    const n = Number(seats);
    if (!Number.isInteger(n) || n < 1 || n > 50) er.seats = "Seats must be 1 to 50";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true); setFormErr(null);
    try {
      await api(`/tables/${initial.id ?? uuid()}`, { method: "PUT", body: { name: name.trim(), seats: n, ...(zone.trim() ? { zone: zone.trim() } : {}), active: true } });
      onClose();
    } catch (err) { setFormErr(errMsg(err)); setBusy(false); }
  }

  return (
    <Modal title={initial.id ? "Edit table" : "New table"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        <Field label="Name" error={errors.name}>{(id, d) => <Input id={id} aria-describedby={d} value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoFocus />}</Field>
        <Field label="Seats" error={errors.seats}>{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" value={seats} onChange={(e) => setSeats(e.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label="Zone (optional)" hint="e.g. Ndani, Nje">{(id, d) => <Input id={id} aria-describedby={d} value={zone} onChange={(e) => setZone(e.target.value)} maxLength={30} />}</Field>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Save</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}
