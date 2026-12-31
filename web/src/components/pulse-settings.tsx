"use client";
import { useState } from "react";
import { api, errMsg } from "@/lib/client";
import type { Business, PulseReport } from "@/lib/types";
import { useApi } from "./use-api";
import { Button, Card, Field, Input, Loading, Notice, Toggle } from "./ui";

const num = (s: string) => Number(s.replace(",", "."));
/** The numbers behind the waiting time. They can be typed, or taken from what this kitchen really did. */
export function PulseSettings({ now }: { now: Business["pulse"] }) {
  const { data } = useApi<PulseReport>("/kitchen/pulse"), std = now ?? { base: 6, per: 1.5, spread: 8 };
  const [on, setOn] = useState(!!now), [f, setF] = useState({ base: String(std.base), per: String(std.per), spread: String(std.spread) }), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ tone: "teal" | "crit"; text: string } | null>(null);
  const set = (k: keyof typeof f, v: string) => { setMsg(null); setF((p) => ({ ...p, [k]: v })); }, m = data?.measured;
  async function save(turn = on) {
    const v = { base: num(f.base), per: num(f.per), spread: num(f.spread) };
    if (turn && !(v.base >= 0 && v.base <= 90 && v.per >= 0 && v.per <= 15 && v.spread >= 5 && v.spread <= 60)) return setMsg({ tone: "crit", text: "Use 0 to 90 minutes for every order, 0 to 15 for every dish, and a range of 5 to 60." });
    setBusy(true); setMsg(null);
    try { await api("/business", { method: "PATCH", body: { pulse: turn ? v : null } }); setOn(turn); setMsg({ tone: "teal", text: turn ? "Saved. Every till has it." : "Kitchen times are off." }); } catch (e) { setMsg({ tone: "crit", text: errMsg(e) }); }
    setBusy(false);
  }
  return (
    <Card>
      <div className="flex items-start justify-between gap-4"><h2 id="kitchen-times" className="scroll-mt-24 text-lg font-semibold">Kitchen times</h2><Toggle checked={on} onChange={(v) => void save(v)} label="Show waiting times" disabled={busy} /></div>
      <p className="mb-5 max-w-prose text-sm text-signal">Tells waiters and cashiers when an order should be ready, from the dishes in the queue. A guest’s time changes only when someone tells the guest. It is a counting rule, not AI.</p>
      {on && <div className="grid max-w-3xl gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Minutes for every order">{(id) => <Input id={id} inputMode="decimal" value={f.base} onChange={(e) => set("base", e.target.value)} maxLength={5} />}</Field>
          <Field label="Minutes for every dish waiting">{(id) => <Input id={id} inputMode="decimal" value={f.per} onChange={(e) => set("per", e.target.value)} maxLength={5} />}</Field>
          <Field label="Range told to the guest, minutes">{(id) => <Input id={id} inputMode="numeric" value={f.spread} onChange={(e) => set("spread", e.target.value)} maxLength={5} />}</Field>
        </div>
        {!data ? <Loading /> : m ? <div className="rounded-xl border border-line p-4"><p className="font-medium">Your kitchen, last 14 days: {m.base} minutes for every order, {m.per} for every dish, range {m.spread}.</p><p className="mb-3 text-sm text-signal">Measured from {data.finished} finished orders. About 7 of 10 fall inside this range.</p><Button onClick={() => { setMsg(null); setF({ base: String(m.base), per: String(m.per), spread: String(m.spread) }); }}>Use these numbers</Button></div>
          : <p className="text-sm text-signal">These are starting numbers. After {data.enough} finished orders DELVE can suggest your kitchen’s own ({data.finished} so far). The kitchen must mark dishes ready.</p>}
        <div><Button variant="primary" busy={busy} onClick={() => void save()}>Save kitchen times</Button></div>
      </div>}
      {msg && <div className="mt-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
    </Card>
  );
}
