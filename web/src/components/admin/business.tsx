"use client";
import Link from "next/link";
import { useState } from "react";
import { api, errMsg } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { methodName, offeredMethods } from "@/lib/pay-methods";
import { Badge, Button, Card, Confirm, ErrorState, Loading, Notice, PageHeader } from "../ui";
import { fmtDay, standing, type Detail, type Payment, type StaffRow } from "./account";
import { ago, TYPE } from "./businesses";
import { AccessDialog, ActivityLog, EditBusiness, ReplaceKey, ResetPin, type AccessAction } from "./dialogs";
import { usePoll } from "./frame";

export function BusinessPage({ id }: { id: string }) {
  const { data, error, reload } = usePoll<Detail>(`/admin/businesses/${id}`);
  const [action, setAction] = useState<AccessAction>(), [panel, setPanel] = useState<"edit" | "log" | "key">(), [pinFor, setPinFor] = useState<StaffRow>(), [remove, setRemove] = useState<Payment>();
  const [note, setNote] = useState<string>();
  const back = <Link href="/admin" className="mb-3 inline-flex min-h-9 items-center text-sm text-signal hover:text-mist">← All businesses</Link>;
  if (!data) return <>{back}{error ? <ErrorState message={error} onRetry={reload} /> : <Loading />}</>;

  const b = data.business, now = data.serverTime, s = standing(b, now);
  const act = (kind: AccessAction["kind"]) => { setNote(undefined); setAction({ kind, b }); };
  const close = () => { setAction(undefined); setPanel(undefined); setPinFor(undefined); setRemove(undefined); };
  const done = (n: string) => { close(); setNote(n); reload(); };

  return (
    <>
      {back}
      <PageHeader title={b.name} sub={`Code ${b.code} · ${TYPE[b.vertical]}${b.mode === "demo" ? " · Demo" : ""} · since ${fmtDay(b.createdAt)}`} actions={<Button onClick={() => setPanel("log")}>Activity log</Button>} />
      <div className="mb-4 space-y-3 empty:hidden">
        {error && <Notice>Showing the last data received. {error}</Notice>}
        {note && <Notice tone="teal">{note}</Notice>}
        {data.activationPending && <Notice><span className="flex flex-wrap items-center justify-between gap-2">The owner has not activated the account yet.<Button small onClick={() => setPanel("key")}>Make a new activation key</Button></span></Notice>}
      </div>

      <Card className="mb-5 p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="max-w-xl">
            <Badge tone={s.tone}>{s.label}</Badge>
            <h2 className="mt-3 text-xl font-semibold tracking-tight">{b.blocked ? "The system is off" : "The system is on"}</h2>
            <p className="mt-1 text-sm text-signal">{s.text}</p>
          </div>
          {b.blocked ? <Button variant="primary" onClick={() => act("start")}>Turn on</Button> : <Button variant="danger" onClick={() => act("stop")}>Shut down</Button>}
        </div>
        <div className="mt-5 border-t border-line pt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">Payments to DELVE</h2>
            <div className="flex flex-wrap gap-2"><Button small className="max-md:min-h-11" onClick={() => act("date")}>Change plan</Button><Button small className="max-md:min-h-11" variant={b.blocked ? "secondary" : "primary"} onClick={() => act("pay")}>Record payment</Button></div>
          </div>
          {!data.payments.length ? <p className="mt-3 text-sm text-signal">No payments recorded yet.</p> : (
            <ul className="mt-2 divide-y divide-line text-sm">
              {data.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-4 py-2">
                  <div className="min-w-0"><p><span className="tnum font-medium">{formatTzs(p.amount)}</span> <span className="text-signal">on {fmtDay(p.at)}, paid until {fmtDay(p.paidUntil - 1)}</span></p>{p.note && <p className="break-words text-signal">{p.note}</p>}</div>
                  <Button small variant="ghost" className="max-md:min-h-11" aria-label={`Remove payment of ${formatTzs(p.amount)}`} onClick={() => { setNote(undefined); setRemove(p); }}>Remove</Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
        <Card>
          <div className="mb-1 flex items-baseline justify-between gap-3"><h2 className="font-semibold">Staff logins</h2><span className="text-sm text-signal">{b.online} of {b.staff} online</span></div>
          <ul className="divide-y divide-line">
            {data.staff.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{p.name} <span className="font-normal text-signal">@{p.username}</span></p>
                  <p className="text-xs text-signal"><span className="capitalize">{p.role}</span>, {!p.active ? "login switched off" : p.online ? <span className="text-teal-hi">online now</span> : p.lastSeenAt == null ? "not signed in yet" : `last seen ${ago(now, p.lastSeenAt).toLowerCase()}`}</p>
                </div>
                <Button small className="max-md:min-h-11" aria-label={`Reset PIN for ${p.name}`} onClick={() => { setNote(undefined); setPinFor(p); }}>Reset PIN</Button>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-semibold">Details</h2><Button small className="max-md:min-h-11" onClick={() => setPanel("edit")}>Edit</Button></div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            {([["Phone", b.phone], ["Address", b.address], ["TIN", b.tin], ["VAT rate", `${b.vatRatePercent}%`], ["Accepts", offeredMethods(b).map((m) => methodName(b, m.id)).join(", ")]] as const).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-signal">{k}</dt><dd className="min-w-0 break-words">{v || <span className="text-signal">Not given</span>}</dd></div>
            ))}
          </dl>
        </Card>
      </div>
      <p className="mt-5 text-sm text-signal">Sales, orders and takings belong to the business and are not shown here.</p>

      {action && <AccessDialog action={action} now={now} onClose={close} onDone={done} />}
      {panel === "edit" && <EditBusiness b={b} onClose={close} onDone={done} />}
      {panel === "log" && <ActivityLog businessId={id} onClose={close} />}
      {panel === "key" && <ReplaceKey businessId={id} onClose={close} />}
      {pinFor && <ResetPin businessId={id} staff={pinFor} onClose={close} onDone={done} />}
      {remove && <RemovePayment businessId={id} payment={remove} onClose={close} onDone={done} />}
    </>
  );
}

function RemovePayment({ businessId, payment, onClose, onDone }: { businessId: string; payment: Payment; onClose: () => void; onDone: (note: string) => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState<string>();
  async function go() {
    setBusy(true); setError(undefined);
    try { await api(`/admin/businesses/${businessId}/payments/${payment.id}`, { method: "DELETE" }); onDone("Payment removed. Check that the paid-until date is still right."); }
    catch (e) { setError(errMsg(e)); setBusy(false); }
  }
  return <Confirm title={`Remove ${formatTzs(payment.amount)}?`} message="Use this for a payment typed by mistake. The paid-until date does not change; use Change plan to correct it." action="Remove payment" busy={busy} error={error} onConfirm={go} onClose={onClose} />;
}
