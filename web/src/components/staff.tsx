"use client";
import { useState, type FormEvent } from "react";
import type { Role, Staff } from "@/lib/types";
import { api, errMsg, uuid } from "@/lib/client";
import { Status } from "./office-bits";
import { Avatar } from "./sign-in";
import { useStore } from "./store";
import { Badge, Button, Confirm, cx, Empty, Field, Input, Modal, Notice, PageHeader, Select, Toggle } from "./ui";

const ROLES: Role[] = ["owner", "manager", "accountant", "cashier", "waiter", "kitchen"];
const FLOOR: Role[] = ["cashier", "waiter", "kitchen"];
const label = (r: string) => r[0].toUpperCase() + r.slice(1);

export function StaffView() {
  const s = useStore();
  const [edit, setEdit] = useState<Partial<Staff> | null>(null);
  const [del, setDel] = useState<Staff | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Server rule: managers manage floor roles only; owners manage everyone.
  const canManage = (m: Staff) => s.me?.role === "owner" || FLOOR.includes(m.role);
  const roles = (s.me?.role === "owner" ? ROLES : FLOOR).filter((r) => (r !== "waiter" && r !== "kitchen") || s.business?.modules.includes(r));

  async function deactivate() {
    if (!del) return;
    setBusy(true); setErr(null);
    try { await api(`/staff/${del.id}`, { method: "DELETE" }); setDel(null); } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  }

  return (
    <>
      <PageHeader title="Staff" sub={`${s.staff.filter((x) => x.active).length} active`} actions={<Button variant="primary" onClick={() => setEdit({ active: true })}>Add staff</Button>} />
      {s.staff.length === 0 ? <Empty>No staff yet.</Empty> : (
        <ul className="card divide-y divide-line px-4 sm:px-5">
          {s.staff.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-x-4 py-3">
              <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
                <Avatar name={m.name} className={cx("size-11", !m.active && "opacity-50")} />
                <div className="min-w-0 flex-1">
                  <p className={cx("break-words font-medium", !m.active && "text-signal")}>{m.name}{m.id === s.me?.id && <span className="ml-1 text-sm font-normal text-signal"> (you)</span>}</p>
                  <p className="truncate text-sm text-signal">@{m.username}</p>
                </div>
                {!m.active && <Status tone="neutral">Inactive</Status>}
                <Badge tone={m.role === "owner" || m.role === "manager" || m.role === "accountant" ? "teal" : "neutral"}>{label(m.role)}</Badge>
              </div>
              <div className="-mb-2 ml-11 flex sm:-mr-3 sm:mb-0 sm:ml-0 sm:w-44 sm:justify-end">
                {(canManage(m) || m.id === s.me?.id) && <Button small variant="ghost" onClick={() => setEdit(m)}>Edit</Button>}
                {m.active && m.id !== s.me?.id && canManage(m) && <Button small variant="ghost" className="text-signal" onClick={() => setDel(m)}>Deactivate</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {edit && <StaffForm initial={edit} roles={roles} isSelf={edit.id === s.me?.id} onClose={() => setEdit(null)} />}
      {del && <Confirm title="Deactivate staff" message={`${del.name} will no longer be able to sign in, and active sessions end immediately.`} action="Deactivate" busy={busy} error={err} onConfirm={deactivate} onClose={() => { setDel(null); setErr(null); }} />}
    </>
  );
}

function StaffForm({ initial, roles, isSelf, onClose }: { initial: Partial<Staff>; roles: Role[]; isSelf: boolean; onClose: () => void }) {
  const creating = !initial.id;
  const [name, setName] = useState(initial.name ?? "");
  const [username, setUsername] = useState(initial.username ?? "");
  const [role, setRole] = useState<Role>(initial.role ?? (roles.includes("waiter") ? "waiter" : "cashier"));
  const [active, setActive] = useState(initial.active ?? true);
  const [pin, setPin] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!name.trim()) er.name = "Name is required";
    if (!/^[a-z0-9._-]{3,32}$/i.test(username.trim())) er.username = "3–32 letters, lowercase, digits, . _ -";
    if ((creating || pin) && !/^\d{4,8}$/.test(pin)) er.pin = "PIN must be 4 to 8 digits";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true); setFormErr(null);
    try {
      await api(`/staff/${initial.id ?? uuid()}`, { method: "PUT", body: { name: name.trim(), username: username.trim().toLowerCase(), role, active, ...(pin ? { pin } : {}) } });
      onClose();
    } catch (err) { setFormErr(errMsg(err)); setBusy(false); }
  }

  return (
    <Modal title={creating ? "New staff member" : `Edit ${initial.name}`} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        <Field label="Full name" error={errors.name}>{(id, d) => <Input id={id} aria-describedby={d} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />}</Field>
        <Field label="Username" error={errors.username}>{(id, d) => <Input id={id} aria-describedby={d} value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" spellCheck={false} maxLength={32} />}</Field>
        <Field label="Role" hint={isSelf ? "You cannot change your own role to lock yourself out." : undefined}>{(id, d) => <Select id={id} aria-describedby={d} value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={isSelf}>{(isSelf ? ROLES : roles).map((r) => <option key={r} value={r}>{label(r)}</option>)}</Select>}</Field>
        <Field label={creating ? "PIN (4–8 digits)" : "New PIN (leave blank to keep current)"} error={errors.pin} hint="Existing PINs are never shown.">
          {(id, d) => <Input id={id} aria-describedby={d} type="password" inputMode="numeric" autoComplete="new-password" value={pin} maxLength={8} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />}
        </Field>
        {!creating && !isSelf && <label className="flex items-center justify-between gap-3"><span>Active</span><Toggle label="Active" checked={active} onChange={setActive} /></label>}
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Save</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}
