"use client";
import Image from "next/image";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import type { Business, Vertical } from "@/lib/types";
import { api, errMsg } from "@/lib/client";
import { Button, Field, Input, Notice, Select } from "./ui";

export function ProvisionForm() {
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [vertical, setVertical] = useState<Vertical>("restaurant");
  const [ownerName, setOwnerName] = useState("");
  const [username, setUsername] = useState("owner");
  const [pin, setPin] = useState("");
  const [sample, setSample] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Business | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!key) er.key = "Provision key is required";
    if (name.trim().length < 2) er.name = "Business name is required";
    if (!ownerName.trim()) er.ownerName = "Owner name is required";
    if (!/^[a-z0-9._-]{3,30}$/i.test(username.trim())) er.username = "3–30 letters, digits, . _ -";
    if (!/^\d{4,8}$/.test(pin)) er.pin = "PIN must be 4 to 8 digits";
    setErrors(er);
    setFormErr(null);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      const r = await api<{ business: Business }>("/businesses", {
        method: "POST",
        headers: { "x-provision-key": key },
        body: { name: name.trim(), vertical, owner: { name: ownerName.trim(), username: username.trim().toLowerCase(), pin }, sampleData: sample },
      });
      setCreated(r.business);
      setKey(""); setPin(""); // never keep secrets around
    } catch (err) { setFormErr(errMsg(err)); }
    setBusy(false);
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-md space-y-5 rounded-3xl border border-line bg-surface p-6">
        <div className="text-center">
          <Image src="/delve-mark.png" alt="DELVE" width={499} height={373} className="mx-auto h-14 w-auto" priority />
          <h1 className="mt-2 text-xl font-semibold">Provision a business</h1>
          <p className="text-sm text-signal">DELVE internal. Requires the provision key.</p>
        </div>
        {created ? (
          <div className="space-y-4 text-center">
            <Notice tone="teal">Business created.</Notice>
            <div>
              <p className="text-sm text-signal">Business code</p>
              <p className="tnum select-all text-4xl font-semibold tracking-widest text-teal-hi" data-testid="business-code">{created.code}</p>
            </div>
            <p className="text-sm text-signal">{created.name} · {created.vertical}. The owner signs in with this code, their username and PIN.</p>
            <div className="flex justify-center gap-2">
              <Link href="/login" className="inline-flex min-h-11 items-center rounded-xl bg-teal px-4 text-sm font-semibold text-on-accent hover:bg-teal-hi">Go to sign in</Link>
              <Button onClick={() => { setCreated(null); setName(""); setOwnerName(""); }}>Create another</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="space-y-4" autoComplete="off">
            {formErr && <Notice tone="crit">{formErr}</Notice>}
            <Field label="Provision key" error={errors.key}>{(id, d) => <Input id={id} aria-describedby={d} type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" />}</Field>
            <Field label="Business name" error={errors.name}>{(id, d) => <Input id={id} aria-describedby={d} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />}</Field>
            <Field label="Vertical">{(id) => <Select id={id} value={vertical} onChange={(e) => setVertical(e.target.value as Vertical)}><option value="restaurant">Restaurant (tables, waiters, kitchen)</option><option value="retail">Retail (counter only)</option></Select>}</Field>
            <Field label="Owner name" error={errors.ownerName}>{(id, d) => <Input id={id} aria-describedby={d} value={ownerName} onChange={(e) => setOwnerName(e.target.value)} maxLength={80} />}</Field>
            <Field label="Owner username" error={errors.username}>{(id, d) => <Input id={id} aria-describedby={d} value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" spellCheck={false} />}</Field>
            <Field label="Owner PIN (4–8 digits)" error={errors.pin}>{(id, d) => <Input id={id} aria-describedby={d} type="password" inputMode="numeric" maxLength={8} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} autoComplete="new-password" />}</Field>
            <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={sample} onChange={(e) => setSample(e.target.checked)} className="size-5 accent-teal" /> Add sample menu{vertical === "restaurant" ? " and tables" : ""}</label>
            <Button type="submit" variant="primary" busy={busy} className="w-full">Create business</Button>
          </form>
        )}
      </div>
    </main>
  );
}
