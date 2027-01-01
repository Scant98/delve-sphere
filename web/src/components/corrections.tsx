"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiRequestError, eatDate, eatDateToMs, errMsg, fmtDateTime, fmtTime, receiptNo, uuid } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { currentMethods, methodName, netPayments } from "@/lib/pay-methods";
import type { Business, Correction, CorrectionsDay, Order, Payment } from "@/lib/types";
import { Amount, TEXT_LINK } from "./office-bits";
import { TYPE_LABEL } from "./order-bits";
import { orderTableName, staffName, useStore } from "./store";
import { Button, Card, cx, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select } from "./ui";

const DAY = 86_400_000;
const digits = (s: string) => s.replace(/\D/g, "").slice(0, 10);
const grouped = (s: string) => (s ? Number(s).toLocaleString("en-US") : "");
const signed = (n: number) => `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("en-US")}`;

/** The key lives only here: leaving the page, or loading it again, asks for the PIN again. */
export function CorrectionsView() {
  const { me } = useStore();
  const [key, setKey] = useState<{ key: string; end: number } | null>(null);
  const [late, setLate] = useState(false);
  const lock = useCallback((ranOut = false) => { setKey(null); setLate(ranOut); }, []);
  // By the clock, not only at the next tap: what is on the screen goes too. A tablet that slept through the time is caught when it wakes.
  useEffect(() => {
    if (!key) return;
    const check = () => { if (Date.now() >= key.end) lock(true); };
    const timer = setInterval(check, 5_000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [key, lock]);
  if (me?.role !== "owner") return <><PageHeader title="Sales correction" /><Empty>Only the owner can correct sales.</Empty></>;
  return key ? <Desk unlockKey={key.key} lock={lock} /> : <Unlock late={late} onKey={setKey} />;
}

function Unlock({ late, onKey }: { late: boolean; onKey: (k: { key: string; end: number }) => void }) {
  const [pin, setPin] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string>();
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!pin) return setError("Enter your PIN");
    setBusy(true); setError(undefined);
    try { const k = await api<{ key: string; ms: number }>("/corrections/unlock", { method: "POST", body: { pin } }); onKey({ key: k.key, end: Date.now() + k.ms }); }
    catch (x) { setError(errMsg(x)); setPin(""); setBusy(false); }
  }
  return (
    <>
      <PageHeader title="Sales correction" sub="Put right a paid bill that was entered wrong." />
      <Card className="max-w-md">
        <form onSubmit={submit} noValidate className="space-y-4">
          <p className={late ? "text-warn" : "text-signal"}>{late ? "The page locked itself after 20 minutes. Enter your PIN to go on." : "Enter your owner PIN again to open this page. It locks when you leave it."}</p>
          <Field label="Owner PIN" error={error}>
            {(id, d) => <Input id={id} aria-describedby={d} type="password" inputMode="numeric" autoComplete="off" maxLength={8} value={pin} onChange={(e) => setPin(digits(e.target.value))} />}
          </Field>
          <Button type="submit" variant="primary" busy={busy}>Open</Button>
        </form>
      </Card>
    </>
  );
}

function Desk({ unlockKey, lock }: { unlockKey: string; lock: (ranOut?: boolean) => void }) {
  const s = useStore(), b = s.business;
  const [today] = useState(() => eatDate(Date.now()));   // the page locks itself long before this is old
  const [day, setDay] = useState(today);
  const [res, setRes] = useState<{ data?: CorrectionsDay; error?: string }>({});
  const [method, setMethod] = useState(""), [find, setFind] = useState("");
  const [open, setOpen] = useState<Order | null>(null), [done, setDone] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  const call = useCallback(async <T,>(path: string, init?: { method: string; body: unknown }) => {
    try { return await api<T>(path, { ...init, headers: { "x-delve-unlock": unlockKey } }); }
    catch (e) { if (e instanceof ApiRequestError && e.code === "locked") lock(true); throw e; }
  }, [unlockKey, lock]);
  useEffect(() => {
    if (!day) return;
    let stale = false;
    call<CorrectionsDay>(`/corrections?day=${day}`).then((data) => { if (!stale) setRes({ data }); }, (e) => { if (!stale) setRes((r) => ({ ...r, error: errMsg(e) })); });
    return () => { stale = true; };
  }, [call, day, nonce]);
  const reload = () => { setRes((r) => ({ data: r.data })); setNonce((n) => n + 1); };
  const go = (d: string) => { setDay(d); setDone(null); };

  const data = res.data?.day === day ? res.data : undefined;
  const wanted = digits(find);
  const shown = data?.orders.filter((o) => (!method || o.payments.some((p) => p.method === method))
    && (!wanted || String(o.number) === wanted || String(o.receiptNo ?? "") === wanted || o.total === Number(wanted) || netPayments(o).some((p) => p.amount === Number(wanted))));

  return (
    <>
      <PageHeader title="Sales correction" sub="Paid bills, one day at a time. Every correction is kept below with its reason." actions={<Button onClick={() => lock()}>Lock</Button>} />
      <div className="mb-4 grid grid-cols-2 items-end gap-2 sm:flex">
        <div className="col-span-2 min-w-0"><Field label="Day">{(id) => <Input id={id} type="date" value={day} max={today} onChange={(e) => go(e.target.value)} />}</Field></div>
        <Button disabled={!day} onClick={() => go(eatDate(eatDateToMs(day) - DAY))}>Day before</Button>
        <Button disabled={!day || day >= today} onClick={() => go(eatDate(eatDateToMs(day) + DAY))}>Day after</Button>
      </div>
      {done && <div className="mb-4"><Notice tone="teal">{done}</Notice></div>}
      {res.error && <div className="mb-4"><ErrorState message={res.error} onRetry={reload} /></div>}
      {!data ? !res.error && !!day && <Loading /> : (
        <div className="grid items-start gap-4 *:min-w-0 xl:grid-cols-2">
          <Card><Compare key={day} d={data} b={b} pick={(m, amount) => { setMethod(m); setFind(String(amount)); document.getElementById("bills")?.scrollIntoView({ block: "start" }); }} /></Card>
          <Card>
            <h2 id="bills" className="mb-3 scroll-mt-20 text-lg font-medium">Paid bills of the day</h2>
            <div className="mb-3 grid gap-3 *:min-w-0 sm:grid-cols-2">
              <Field label="Paid by">{(id) => (
                <Select id={id} value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="">Every method</option>
                  {[...new Set([...currentMethods(b).map((m) => m.id), ...Object.keys(data.byMethod)])].map((m) => <option key={m} value={m}>{methodName(b, m)}</option>)}
                </Select>)}</Field>
              <Field label="Amount, bill or receipt number">{(id) => <Input id={id} inputMode="numeric" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} placeholder="e.g. 10,000" />}</Field>
            </div>
            {!shown?.length ? <Empty>{data.orders.length ? "No bill fits. Clear the filter to see them all." : "No bills were paid on this day."}</Empty> : (
              <ul className="-mb-2 divide-y divide-line">
                {shown.map((o) => (
                  <li key={o.id} className="flex items-start gap-3 py-3">
                    <div className="min-w-0 flex-1 break-words">
                      <p><span className="tnum mr-1 font-semibold">#{o.number}</span> {orderTableName(s.tables, o) ?? TYPE_LABEL[o.type]} <span className="tnum text-signal">{fmtTime(o.closedAt ?? o.updatedAt)}</span></p>
                      <p>{paidText(b, netPayments(o))}</p>
                      <p className="text-sm text-signal">{receiptNo(o.receiptNo)} · {o.staffName ?? staffName(s.staff, o.staffId)}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <Amount n={o.total} className="font-semibold" />
                      <Button small onClick={() => { setOpen(o); setDone(null); }} aria-label={`Correct bill ${o.number}`}>Correct</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="xl:col-span-2"><Log log={data.log} b={b} /></Card>
        </div>
      )}
      {open && <Correct o={open} b={b} call={call} onStale={reload} onClose={() => setOpen(null)} onDone={(m) => { setOpen(null); setDone(m); reload(); }} />}
    </>
  );
}

const paidText = (b: Business | null, ps: Payment[]) => ps.map((p) => `${methodName(b, p.method)} ${p.amount.toLocaleString("en-US")}${p.reference ? ` (${p.reference})` : ""}`).join(" + ");

// A phone has room for two columns: the system's amount stands under the method, and what it is out by under the box.
const WIDE = "hidden sm:table-cell";
const Under = ({ v }: { v: number }) => <span className="tnum block text-sm font-normal whitespace-nowrap text-signal sm:hidden">System {v.toLocaleString("en-US")}</span>;
const Out = ({ n }: { n: number }) => <span className={cx("font-semibold", n ? "text-warn" : "text-signal")}>{n ? signed(n) : "OK"}</span>;
const OutUnder = ({ n }: { n: number }) => <span className="mt-1 block text-sm sm:hidden">{n !== 0 && "Out by "}<Out n={n} /></span>;

/** What was really counted, against the system. Nothing typed here is saved: it only shows where to look. */
function Compare({ d, b, pick }: { d: CorrectionsDay; b: Business | null; pick: (method: string, amount: number) => void }) {
  const [counted, setCounted] = useState<Record<string, string>>({});
  const rows = [...new Set([...currentMethods(b).filter((m) => m.on).map((m) => m.id), ...Object.keys(d.byMethod)])];
  const off = rows.filter((m) => counted[m]).map((m) => ({ m, diff: (d.byMethod[m] ?? 0) - Number(counted[m]) })).filter((x) => x.diff !== 0);
  const all = rows.every((m) => counted[m]), sum = rows.reduce((t, m) => t + Number(counted[m] || 0), 0);
  const cell = "tnum whitespace-nowrap py-2 pl-2 text-right sm:pl-3";
  return (
    <>
      <h2 className="text-lg font-medium">Compare with what you counted</h2>
      <p className="mb-1 text-sm text-signal">Type what really came in. This is not saved; it shows which method is out and by how much.</p>
      <table className="w-full text-left">
        <thead className="border-b border-line text-sm text-signal"><tr><th scope="col" className="py-2 font-medium">Method</th><th scope="col" className={cx(cell, WIDE, "font-medium")}>System</th><th scope="col" className={cx(cell, "font-medium")}>Counted</th><th scope="col" className={cx(cell, WIDE, "font-medium")}>Out by</th></tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map((m) => {
            const v = d.byMethod[m] ?? 0, diff = counted[m] ? v - Number(counted[m]) : 0;
            return (
              <tr key={m}><th scope="row" className="break-words py-2 font-medium">{methodName(b, m)}<Under v={v} /></th><td className={cx(cell, WIDE)}>{v.toLocaleString("en-US")}</td>
                <td className={cell}><Input aria-label={`${methodName(b, m)}: counted`} inputMode="numeric" autoComplete="off" className="ml-auto max-w-36 min-w-32 text-right" value={grouped(counted[m] ?? "")} onChange={(e) => setCounted({ ...counted, [m]: digits(e.target.value) })} />{counted[m] && <OutUnder n={diff} />}</td>
                <td className={cx(cell, WIDE)}>{counted[m] && <Out n={diff} />}</td></tr>
            );
          })}
        </tbody>
        <tfoot><tr className="border-t-2 border-line font-semibold"><th scope="row" className="py-2">Total<Under v={d.gross} /></th><td className={cx(cell, WIDE)}>{d.gross.toLocaleString("en-US")}</td><td className={cell}>{sum ? sum.toLocaleString("en-US") : ""}{all && <OutUnder n={d.gross - sum} />}</td><td className={cx(cell, WIDE)}>{all && <Out n={d.gross - sum} />}</td></tr></tfoot>
      </table>
      {off.filter((x) => x.diff > 0).map(({ m, diff }) => {
        const hits = d.orders.filter((o) => netPayments(o).some((p) => p.method === m && p.amount === diff));
        return (
          <div key={m} className="mt-3 rounded-xl bg-raised px-3.5 py-3">
            <p className="font-medium">{methodName(b, m)} is {formatTzs(diff)} too high.</p>
            <p>{hits.length ? `Bills with exactly that by ${methodName(b, m)}: ${hits.slice(0, 6).map((o) => `#${o.number}`).join(", ")}${hits.length > 6 ? ` and ${hits.length - 6} more` : ""}.`
              : "No single bill has exactly that amount, so more than one is wrong, or only part of one."}</p>
            {hits.length > 0 && <button type="button" className={`-mb-2 min-h-11 ${TEXT_LINK}`} onClick={() => pick(m, diff)}>Show them</button>}
          </div>
        );
      })}
      {all && sum !== d.gross && <p className="mt-3 text-signal">The totals differ too, so changing the method is not enough: a bill is missing, was entered twice, or never happened.</p>}
      {Object.keys(d.unfinished).length > 0 && <p className="mt-3 text-sm text-warn">Also taken on bills that are not finished yet: {Object.entries(d.unfinished).map(([m, v]) => `${methodName(b, m)} ${formatTzs(v)}`).join(", ")}.</p>}
    </>
  );
}

interface Row { key: string; id?: string; method: string; amount: string; reference: string }
type Call = <T>(path: string, init?: { method: string; body: unknown }) => Promise<T>;
function Correct({ o, b, call, onStale, onClose, onDone }: { o: Order; b: Business | null; call: Call; onStale: () => void; onClose: () => void; onDone: (message: string) => void }) {
  const was = netPayments(o);
  const [rows, setRows] = useState<Row[]>(() => was.map((p) => ({ key: p.id, id: p.id, method: p.method, amount: String(p.amount), reference: p.reference ?? "" })));
  const [cancelling, setCancelling] = useState(false), [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const sent = useRef({ ask: "", id: "" });
  const left = o.total - rows.reduce((t, r) => t + Number(r.amount || 0), 0);
  const same = rows.length === was.length && rows.every((r, i) => r.method === was[i].method && Number(r.amount) === was[i].amount && r.reference.trim() === (was[i].reference ?? ""));
  const methods = [...new Set([...currentMethods(b).map((m) => m.id), ...was.map((p) => p.method)])];
  const set = (key: string, v: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...v } : r)));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!cancelling && same) return setError("Nothing is changed yet.");
    if (!cancelling && (left !== 0 || rows.some((r) => !Number(r.amount)))) return setError(`The payments must add up to ${formatTzs(o.total)}.`);
    if (!reason.trim()) return setError("Write the reason. It is kept with the correction.");
    setBusy(true); setError(null);
    const payments = rows.map((r) => ({ id: r.id, method: r.method, amount: Number(r.amount), reference: r.reference.trim() || undefined }));
    // The same thing sent again keeps its id, so it is done once; anything else is a new correction.
    const ask = JSON.stringify([cancelling, reason.trim(), cancelling || payments]);
    if (sent.current.ask !== ask) sent.current = { ask, id: uuid() };
    const base = { id: sent.current.id, reason: reason.trim(), seen: o.updatedAt };
    try {
      if (cancelling) await call(`/corrections/orders/${o.id}/cancel`, { method: "POST", body: base });
      else await call(`/corrections/orders/${o.id}/payments`, { method: "PUT", body: { ...base, payments } });
      onDone(cancelling ? `Bill #${o.number} is cancelled. The report and the books are corrected.` : `Bill #${o.number} is corrected. The report and the books are corrected too.`);
    } catch (x) {
      setError(errMsg(x)); setBusy(false);
      if (x instanceof ApiRequestError && x.status === 409) onStale();
    }
  }
  return (
    <Modal title={cancelling ? `Cancel bill #${o.number}` : `Correct bill #${o.number}`} onClose={onClose} sticky={busy}>
      <form onSubmit={save} noValidate className="space-y-4">
        <p className="text-sm text-signal">{receiptNo(o.receiptNo)} · {fmtDateTime(o.closedAt ?? o.updatedAt)} · {o.items.filter((i) => !i.voided).map((i) => `${i.qty} × ${i.name}`).join(", ")}</p>
        {cancelling ? (
          <Notice>Only for a sale that never happened, such as a test or a bill entered twice. {formatTzs(o.total)} comes off the sales of that day, and the bill stays in the list as void.</Notice>
        ) : (
          <fieldset className="space-y-3">
            <legend className="mb-3 font-medium">How was it really paid? <span className="whitespace-nowrap">Bill: {formatTzs(o.total)}</span></legend>
            {rows.map((r, i) => (
              <div key={r.key} className="space-y-2 border-b border-line pb-3">
                <div className={cx("grid gap-2 *:min-w-0", rows.length > 1 ? "grid-cols-[1fr_1fr_auto]" : "grid-cols-2")}>
                  <Select aria-label={`Payment ${i + 1}: method`} value={r.method} onChange={(e) => set(r.key, { method: e.target.value, ...(e.target.value === "cash" ? { reference: "" } : {}) })}>
                    {methods.map((m) => <option key={m} value={m}>{methodName(b, m)}</option>)}
                  </Select>
                  <Input aria-label={`Payment ${i + 1}: amount`} inputMode="numeric" autoComplete="off" className="text-right" value={grouped(r.amount)} onChange={(e) => set(r.key, { amount: digits(e.target.value) })} />
                  {rows.length > 1 && <Button onClick={() => setRows(rows.filter((x) => x.key !== r.key))} aria-label={`Remove payment ${i + 1}`}>✕</Button>}
                </div>
                {r.method !== "cash" && <Input aria-label={`Payment ${i + 1}: transaction ID`} placeholder="Transaction ID (optional)" maxLength={100} autoComplete="off" value={r.reference} onChange={(e) => set(r.key, { reference: e.target.value })} />}
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button small disabled={rows.length >= 10} onClick={() => setRows([...rows, { key: uuid(), method: methods.find((m) => !rows.some((r) => r.method === m)) ?? methods[0], amount: left > 0 ? String(left) : "", reference: "" }])}>Add another payment</Button>
              {left !== 0 && <p role="status" className="tnum font-medium text-warn">{left > 0 ? `${formatTzs(left)} still to place` : `${formatTzs(-left)} too much`}</p>}
            </div>
          </fieldset>
        )}
        <Field label="Reason" hint="Kept with your name and the time.">{(f, d) => <Input id={f} aria-describedby={d} maxLength={200} autoComplete="off" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={cancelling ? "e.g. Test bill" : "e.g. Paid in cash, entered as CRDB"} />}</Field>
        {error && <Notice tone="crit">{error}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant={cancelling ? "danger" : "primary"} busy={busy}>{cancelling ? "Cancel this sale" : "Save correction"}</Button>
          <Button disabled={busy} onClick={() => { if (cancelling) { setCancelling(false); setError(null); } else onClose(); }}>Back</Button>
          {!cancelling && <Button variant="ghost" className="ml-auto text-crit" disabled={busy} onClick={() => { setCancelling(true); setError(null); }}>This sale never happened</Button>}
        </div>
      </form>
    </Modal>
  );
}

function Log({ log, b }: { log: Correction[]; b: Business | null }) {
  return (
    <>
      <h2 className="text-lg font-medium">Corrections made</h2>
      <p className="mb-1 text-sm text-signal">Newest first. They cannot be changed or removed.</p>
      {!log.length ? <Empty>Nothing has been corrected yet.</Empty> : (
        <ul className="-mb-2 divide-y divide-line">
          {log.map((c) => (
            <li key={c.id} className="space-y-0.5 py-3">
              <p className="font-medium">#{c.number} · {c.kind === "cancel" ? "Sale cancelled" : "Payment corrected"} · {formatTzs(c.total)} <span className="font-normal whitespace-nowrap text-signal">({c.day})</span></p>
              <p className="break-words">{paidText(b, c.before)}{c.change ? `, change ${c.change.toLocaleString("en-US")}` : ""} → {c.kind === "cancel" ? "nothing" : paidText(b, c.after)}</p>
              <p className="break-words text-sm text-signal">{c.reason} · {c.staffName}, {fmtDateTime(c.at)}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
