"use client";
import { useEffect, useState } from "react";
import { api, errMsg, fmtTime } from "@/lib/client";
import { formatTzs, METHOD_LABEL } from "@/lib/money";
import type { MoneyIn, MoneyView } from "@/lib/types";
import { useStore } from "./store";
import { useApi } from "./use-api";
import { Badge, Button, Field, Input, Modal, Notice } from "./ui";

/** For the owner: mobile money asked for, received without a bill, and put on a bill today. */
export function MoneyCard() {
  const s = useStore(), { data, reload } = useApi<MoneyView>("/payments/received"), [what, setWhat] = useState<MoneyIn | null>(null);
  const asked = s.orders.reduce((n, o) => n + (o.requests?.length ?? 0), 0), boss = s.me?.role === "owner" || s.me?.role === "manager";
  useEffect(() => { reload(); }, [s.money, asked, reload]);
  if (!data || (!data.waiting.length && !data.today.length && !data.asked.count)) return null;
  return (
    <section className="mt-8" aria-labelledby="mobile-money">
      <h2 id="mobile-money" className="mb-3 text-lg font-semibold">Mobile money</h2>
      <p className="mb-3 text-sm text-signal">{[data.asked.count > 0 && `${formatTzs(data.asked.amount)} asked for and not confirmed`, data.waiting.length > 0 && `${formatTzs(data.waiting.reduce((n, m) => n + m.amount, 0))} received on no bill`, data.repeats > 0 && `${data.repeats} repeated ${data.repeats === 1 ? "report" : "reports"} ignored today`].filter(Boolean).join(" · ") || "Everything received today is on a bill."}</p>
      <ul className="space-y-2">{[...data.waiting, ...data.today].map((m) => (
        <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-line bg-surface px-4 py-3">
          <span className="min-w-0 flex-1 text-sm break-words text-signal">{[METHOD_LABEL[m.method], m.reference, m.payer, fmtTime(m.at), m.repeats > 0 && `reported ${m.repeats + 1} times`, m.note].filter(Boolean).join(" · ")}</span>
          <Badge tone={m.status === "waiting" ? "warn" : m.status === "matched" ? "teal" : "neutral"}>{m.status === "waiting" ? "On no bill" : m.status === "matched" ? `Order #${m.orderNumber ?? "?"}` : "Not for a bill"}</Badge>
          <span className="tnum font-semibold">{formatTzs(m.amount)}</span>
          {boss && m.status === "waiting" && <Button variant="ghost" onClick={() => setWhat(m)}>Not for a bill</Button>}
        </li>))}</ul>
      {what && <Dismiss m={what} onClose={() => setWhat(null)} onDone={() => { setWhat(null); reload(); }} />}
    </section>
  );
}
function Dismiss({ m, onClose, onDone }: { m: MoneyIn; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  return (
    <Modal title="Not for a bill" onClose={onClose}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await api(`/payments/received/${m.id}/dismiss`, { method: "POST", body: { note } }); onDone(); } catch (x) { setErr(errMsg(x)); setBusy(false); } }}>
        <p className="text-sm text-signal">{formatTzs(m.amount)}, {m.reference}. It stays in the list with your note. It is not counted as a sale, and nothing is sent back: return the money from the business phone if needed.</p>
        <Field label="What was it for?">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={150} autoFocus />}</Field>
        {err && <Notice tone="crit">{err}</Notice>}
        <Button type="submit" variant="primary" busy={busy} disabled={!note.trim()}>Save</Button>
      </form>
    </Modal>
  );
}
