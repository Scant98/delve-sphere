"use client";
import Link from "next/link";
import { useState } from "react";
import type { BooksInfo, Check, CloseView } from "@/lib/books";
import { fmtDateTime } from "@/lib/client";
import { useStore } from "../store";
import { useApi } from "../use-api";
import { Badge, Button, Card, Confirm, cx, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select } from "../ui";
import { BooksGate, fmtMonth, FormShell, Table, Td, Th, useSubmit } from "./bits";

// ---------- shared by People, Assets and Tax ----------
export type Info = BooksInfo & { from: string };
export const addMonth = (m: string, n: number) => {
  const i = Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1 + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
};
/** Newest first, from the month the books start to the current one. */
export function MonthSelect({ info, value, onChange, label = "Month" }: { info: Info; value: string; onChange: (m: string) => void; label?: string }) {
  const months: string[] = [];
  for (let m = info.today.slice(0, 7); m >= info.from.slice(0, 7); m = addMonth(m, -1)) months.push(m);
  if (!months.includes(value)) months.unshift(value);
  return <div className="w-52 max-w-full"><Field label={label}>{(id) => <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>{months.map((m) => <option key={m} value={m}>{fmtMonth(m)}</option>)}</Select>}</Field></div>;
}
/** Reverses the entry behind something; the server takes the register row out with it. */
export function UndoEntry({ entryId, title, message, onClose, onDone }: { entryId: string; title: string; message: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const s = useSubmit(onDone);
  return (
    <Modal title={title} onClose={onClose} sticky={s.busy}>
      <FormShell action="Undo" busy={s.busy} error={s.error} onCancel={onClose} onSubmit={() => s.submit(`/books/entries/${entryId}/reverse`, { id: s.id, reason: reason.trim() })}>
        <p className="text-sm text-signal">{message}</p>
        <Field label="Why">{(id) => <Input id={id} value={reason} onChange={(e) => setReason(e.target.value)} required pattern=".*\S.*" title="Say why" maxLength={150} />}</Field>
      </FormShell>
    </Modal>
  );
}

// ---------- month end ----------
const STATUS = { pass: ["teal", "Passed"], warn: ["warn", "Look at this"], fail: ["crit", "Fix first"] } as const;
const FIX: Record<string, readonly [href: string, label: string]> = {
  stock: ["/stock", "Go to Stock"], depreciation: ["/assets", "Go to Assets"], payroll: ["/people", "Go to People & pay"], vat: ["/tax", "Go to Tax"],
  negative: ["/money", "Go to Money"], counted: ["/money", "Go to Money"], capital: ["/journal", "Go to Journal"], suppliers: ["/suppliers", "Go to Suppliers"],
  assets: ["/assets", "Go to Assets"], wages: ["/people", "Go to People & pay"], open_orders: ["/orders", "Go to Orders"],
};

export function MonthEndView() {
  return <BooksGate>{(info, reload) => <MonthEnd info={info} reloadBooks={reload} />}</BooksGate>;
}

function MonthEnd({ info, reloadBooks }: { info: Info; reloadBooks: () => void }) {
  const r = useStore().me?.role, owner = r === "owner" || r === "accountant";
  const thisMonth = info.today.slice(0, 7);
  const next = info.closedThrough ? addMonth(info.closedThrough, 1) : info.from.slice(0, 7);
  const [picked, setPicked] = useState<string | null>(null);
  const month = picked ?? (next > thisMonth ? thisMonth : next);
  const { data, error, loading, reload } = useApi<CloseView>(`/books/close?month=${month}`);
  const [ask, setAsk] = useState<"close" | "reopen" | null>(null);
  const done = () => { setPicked(month); setAsk(null); reload(); reloadBooks(); };
  const s = useSubmit(done);
  const open = (a: "close" | "reopen") => { s.setError(null); setAsk(a); };

  const view = data?.month === month ? data : undefined;
  const count = (st: Check["status"]) => view?.checks.filter((c) => c.status === st).length ?? 0;
  const salesOnly = view?.checks.some((c) => c.key === "sales" && c.status === "fail") ?? false;   // closing re-posts the month from the till before it checks
  const fails = count("fail"), warnings = view?.checks.filter((c) => c.status === "warn") ?? [];

  return (
    <>
      <PageHeader title="Month end" sub="Check the month, then close it so its figures cannot change." actions={<MonthSelect info={info} value={month} onChange={setPicked} />} />
      {error ? <ErrorState message={error} onRetry={reload} /> : !view ? <Loading label="Checking the month…" /> : (
        <div className={cx("space-y-5", loading && "opacity-60")} aria-busy={loading}>
          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Checks for {fmtMonth(month)}</h2>
              <Badge tone={view.closed ? "neutral" : fails ? "crit" : warnings.length ? "warn" : "teal"}>{view.closed ? "Closed" : `${count("pass")} of ${view.checks.length} passed`}</Badge>
            </div>
            {view.checks.length === 0 ? <Empty>Nothing to check for this month.</Empty> : (
              <ul className="divide-y divide-line">
                {view.checks.map((c) => {
                  const [tone, label] = STATUS[c.status], fix = FIX[c.key];
                  return (
                    <li key={c.key} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:gap-4">
                      <span className="sm:w-28 sm:shrink-0"><Badge tone={tone}>{label}</Badge></span>
                      <div className="min-w-0 flex-1"><p className="text-sm font-medium">{c.name}</p><p className="mt-0.5 text-sm break-words text-signal">{c.detail}</p></div>
                      {c.status !== "pass" && fix && <Link href={fix[0]} className="inline-flex min-h-9 shrink-0 items-center text-sm font-medium text-teal-hi underline-offset-4 hover:underline">{fix[1]}</Link>}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card className="space-y-3">
            <h2 className="text-lg font-semibold">{view.closed ? `${fmtMonth(month)} is closed` : `Close ${fmtMonth(month)}`}</h2>
            <p className="text-sm text-signal">Closing locks the month: no sale, payment, bill or wage can be dated in it afterwards. Months close in order. Anything found later is corrected with a reversing entry in an open month, so signed statements never change.</p>
            {!owner && <Notice>Only the owner or the accountant can close or reopen a month.</Notice>}
            {view.closed
              ? month === info.closedThrough
                ? owner && <><p className="text-sm text-signal">This is the latest closed month, so it can be reopened. The reopening is kept on record.</p><Button disabled={loading} onClick={() => open("reopen")}>Reopen {fmtMonth(month)}</Button></>
                : <p className="text-sm text-signal">Only the latest closed month can be reopened.</p>
              : <>
                  <p className="text-sm">{fails ? `${fails} ${fails === 1 ? "check" : "checks"} to fix before this month can close.` : warnings.length ? `Ready to close. ${warnings.length} ${warnings.length === 1 ? "point" : "points"} worth a look first.` : "Every check passes."}</p>
                  {owner && <Button variant="primary" disabled={fails > (salesOnly ? 1 : 0) || loading} onClick={() => open("close")}>Close {fmtMonth(month)}</Button>}
                </>}
          </Card>

          <Card>
            <h2 className="mb-2 text-lg font-semibold">Months</h2>
            <Table caption="Months and whether they are closed" head={<><Th>Month</Th><Th>State</Th><Th>Closed</Th><Th><span className="sr-only">Open</span></Th></>}>
              {view.months.map((m) => (
                <tr key={m.month} className={m.month === month ? "bg-raised" : undefined}>
                  <Td strong={m.month === month}>{fmtMonth(m.month)}</Td>
                  <Td><Badge tone={m.closed ? "neutral" : "teal"}>{m.closed ? "Closed" : "Open"}</Badge></Td>
                  <Td className="whitespace-nowrap text-signal">{m.closed && m.closedAt ? `${fmtDateTime(m.closedAt)}${m.closedBy ? ` by ${m.closedBy}` : ""}` : "–"}</Td>
                  <Td right><Button small variant="ghost" aria-label={`View ${fmtMonth(m.month)}`} disabled={m.month === month} onClick={() => setPicked(m.month)}>View</Button></Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      )}

      {ask === "close" && (
        <Modal title={`Close ${fmtMonth(month)}?`} onClose={() => setAsk(null)} sticky={s.busy}>
          <FormShell action={`Close ${fmtMonth(month)}`} busy={s.busy} error={s.error} onCancel={() => setAsk(null)} onSubmit={() => s.submit("/books/close", { month })}>
            <p className="text-sm text-signal">Nothing more can be dated in this month. You can reopen it later if it is still the latest closed month.</p>
            {warnings.length > 0 && (
              <div className="rounded-xl border border-warn/40 bg-warn/10 px-3 py-2 text-sm">
                <p className="font-medium text-warn">You are closing with these open:</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">{warnings.map((w) => <li key={w.key}>{w.name}: {w.detail}</li>)}</ul>
              </div>
            )}
          </FormShell>
        </Modal>
      )}
      {ask === "reopen" && (
        <Confirm title={`Reopen ${fmtMonth(month)}?`} action="Reopen" busy={s.busy} error={s.error} onClose={() => setAsk(null)} onConfirm={() => s.submit("/books/reopen", { month })}
          message="Its figures can change again, so statements already given out may no longer match. Close it again when the correction is made." />
      )}
    </>
  );
}
