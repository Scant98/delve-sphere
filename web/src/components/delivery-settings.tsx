"use client";
import { useState } from "react";
import { api, errMsg, uuid } from "@/lib/client";
import type { DeliverySetup } from "@/lib/types";
import { Button, Card, Input, Notice } from "./ui";

interface AreaRow { key: string; name: string; fee: string }
interface RiderRow { id: string; name: string; phone: string }
const digits = (s: string) => s.replace(/\D/g, "").slice(0, 9);
const same = (l: string[]) => new Set(l.map((x) => x.trim().toLowerCase())).size !== l.length;

/** Where the business delivers, for how much, and who carries it. The till shows its Deliveries only once this is saved. */
export function DeliverySettings({ now }: { now?: DeliverySetup }) {
  const [areas, setAreas] = useState<AreaRow[]>(() => (now?.areas ?? []).map((a) => ({ key: uuid(), name: a.name, fee: String(a.fee) }))), [riders, setRiders] = useState<RiderRow[]>(() => (now?.riders ?? []).map((r) => ({ id: r.id, name: r.name, phone: r.phone ?? "" })));
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ tone: "teal" | "crit"; text: string } | null>(null);
  const area = (key: string, p: Partial<AreaRow>) => { setMsg(null); setAreas((l) => l.map((a) => (a.key === key ? { ...a, ...p } : a))); };
  const rider = (id: string, p: Partial<RiderRow>) => { setMsg(null); setRiders((l) => l.map((r) => (r.id === id ? { ...r, ...p } : r))); };
  async function save() {
    const a = areas.filter((x) => x.name.trim() || x.fee), r = riders.filter((x) => x.name.trim() || x.phone.trim());
    const wrong = a.some((x) => !x.name.trim()) ? "Every area needs a name." : a.some((x) => !x.fee) ? "Every area needs a fee. Write 0 if delivery there is free." : same(a.map((x) => x.name)) ? "Two areas have the same name."
      : r.some((x) => !x.name.trim()) ? "Every rider needs a name." : same(r.map((x) => x.name)) ? "Two riders have the same name." : !a.length && r.length ? "Add at least one area." : null;
    if (wrong) return setMsg({ tone: "crit", text: wrong });
    setBusy(true); setMsg(null);
    try {
      await api("/business", { method: "PATCH", body: { delivery: a.length ? { areas: a.map((x) => ({ name: x.name.trim(), fee: Number(x.fee) })), riders: r.map((x) => ({ id: x.id, name: x.name.trim(), phone: x.phone.trim() || undefined })) } : null } });
      setAreas(a); setRiders(r); setMsg({ tone: "teal", text: a.length ? "Saved. Every till has it." : "Saved. Deliveries are off." });
    } catch (e) { setMsg({ tone: "crit", text: errMsg(e) }); }
    setBusy(false);
  }
  return (
    <Card>
      <h2 id="deliveries" className="scroll-mt-24 text-lg font-semibold">Deliveries</h2>
      <p className="mb-5 text-sm text-signal">Areas and fees are offered when the counter takes a delivery by phone or WhatsApp. The fee is added to the bill, with VAT included like your other prices. Riders do not need a login.</p>
      <div className="grid gap-8 lg:grid-cols-2">
        <section><h3 className="mb-2 font-medium">Areas</h3>
          <ul className="space-y-2">{areas.map((a) => (
            <li key={a.key} className="grid grid-cols-[minmax(0,1fr)_7.5rem_auto] gap-2 max-[420px]:grid-cols-[minmax(0,1fr)_auto]"><Input aria-label="Area" placeholder="Area" value={a.name} onChange={(e) => area(a.key, { name: e.target.value })} maxLength={40} />
              <Input aria-label={`Fee for ${a.name || "this area"}, TZS`} placeholder="Fee, TZS" inputMode="numeric" value={a.fee && Number(a.fee).toLocaleString("en-US")} onChange={(e) => area(a.key, { fee: digits(e.target.value) })} className="tnum text-right max-[420px]:order-last max-[420px]:col-span-2" />
              <Button variant="ghost" onClick={() => { setMsg(null); setAreas((l) => l.filter((x) => x.key !== a.key)); }} aria-label={`Remove ${a.name || "area"}`}>Remove</Button></li>))}</ul>
          <Button className="mt-3" onClick={() => setAreas((l) => [...l, { key: uuid(), name: "", fee: "" }])}>Add an area</Button></section>
        <section><h3 className="mb-2 font-medium">Riders</h3>
          <ul className="space-y-2">{riders.map((r) => (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_8.5rem_auto] gap-2 max-[420px]:grid-cols-[minmax(0,1fr)_auto]"><Input aria-label="Rider's name" placeholder="Name" value={r.name} onChange={(e) => rider(r.id, { name: e.target.value })} maxLength={60} />
              <Input aria-label={`Phone of ${r.name || "this rider"}`} placeholder="Phone" type="tel" value={r.phone} onChange={(e) => rider(r.id, { phone: e.target.value })} maxLength={30} className="max-[420px]:order-last max-[420px]:col-span-2" />
              <Button variant="ghost" onClick={() => { setMsg(null); setRiders((l) => l.filter((x) => x.id !== r.id)); }} aria-label={`Remove ${r.name || "rider"}`}>Remove</Button></li>))}</ul>
          <Button className="mt-3" onClick={() => setRiders((l) => [...l, { id: uuid(), name: "", phone: "" }])}>Add a rider</Button></section>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3"><Button variant="primary" busy={busy} onClick={save}>Save deliveries</Button>{msg && <Notice tone={msg.tone}>{msg.text}</Notice>}</div>
    </Card>
  );
}
