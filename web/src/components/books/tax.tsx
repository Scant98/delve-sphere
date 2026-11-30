"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { TaxView as TaxData } from "@/lib/books";
import { formatTzs } from "@/lib/money";
import { useApi } from "../use-api";
import { Badge, Button, Card, cx, ErrorState, Field, Loading, Modal, Notice, PageHeader, Select } from "../ui";
import { BooksGate, DateField, fmtDay, fmtMonth, FormShell, MoneyInput, num, parseMoney, useSubmit } from "./bits";
import { addMonth, MonthSelect, UndoEntry, type Info } from "./month-end";

const Row = ({ label, value, strong }: { label: ReactNode; value: number; strong?: boolean }) => (
  <div className={cx("flex items-baseline justify-between gap-4 py-2 text-sm", strong && "font-semibold")}><dt>{label}</dt><dd className="tnum whitespace-nowrap">{num(value)}</dd></div>
);
const link = "font-medium text-teal-hi underline underline-offset-4";
const PayInMoney = () => <Link href="/money" className="inline-flex min-h-11 items-center rounded-xl border border-line bg-raised px-4 text-sm hover:border-teal">Record a payment in Money</Link>;

export function TaxView() {
  return <BooksGate>{(info) => <Tax info={info} />}</BooksGate>;
}

function Tax({ info }: { info: Info }) {
  const thisMonth = info.today.slice(0, 7), last = addMonth(thisMonth, -1);
  const [month, setMonth] = useState(last >= info.from.slice(0, 7) ? last : thisMonth);
  const { data, error, loading, reload } = useApi<TaxData>(`/books/tax?month=${month}`);
  return (
    <>
      <PageHeader title="Tax" sub="Amounts in TZS" actions={<MonthSelect info={info} value={month} onChange={setMonth} />} />
      {error ? <ErrorState message={error} onRetry={reload} /> : !data || data.month !== month ? <Loading /> : (
        <div className={cx("space-y-5", loading && "opacity-60")} aria-busy={loading}>
          <Vat key={`vat-${month}`} info={info} t={data} loading={loading} reload={reload} />
          <Threshold info={info} t={data} />
          <Income info={info} t={data} reload={reload} />
          <p className="text-sm text-signal">These are working figures from the books, not a filing. The return itself is made with the TRA.</p>
        </div>
      )}
    </>
  );
}

function Vat({ info, t, loading, reload }: { info: Info; t: TaxData; loading: boolean; reload: () => void }) {
  const v = t.vat, name = fmtMonth(t.month);
  const [undo, setUndo] = useState(false);
  const s = useSubmit(reload);
  const credit = v.due < 0, closed = !!info.closedThrough && t.month <= info.closedThrough;
  const waiting = t.month >= info.today.slice(0, 7) ? `${name} can be declared once the month has ended.`
    : closed ? `${name} is closed. Reopen it in Month end to declare its VAT.`
    : "There is nothing to declare, or another return has to be declared first.";
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">VAT for {name}</h2>
        {v.declared ? <Badge tone="teal">Declared</Badge> : v.rate > 0 ? <Badge tone="warn">Not declared</Badge> : <Badge>VAT off</Badge>}
      </div>
      {v.rate > 0 && !v.vrn && <Notice>VAT is charged at {v.rate}% but there is no VRN on record. Only a registered business may charge VAT. <Link href="/settings" className="underline">Add the VRN in Settings</Link>.</Notice>}
      <dl className="max-w-xl divide-y divide-line">
        <Row label="Sales, before VAT" value={v.salesNet} />
        <Row label={v.rate > 0 ? `VAT charged on sales (${v.rate}%)` : "VAT charged on sales"} value={v.outputVat} />
        <Row label="Less VAT reclaimed on purchases" value={-v.inputVat} />
        <Row label={credit ? "Credit carried forward" : "VAT due for the month"} value={Math.abs(v.due)} strong />
      </dl>
      {credit && <p className="text-sm text-signal">More VAT was paid on purchases than charged on sales. The credit is set against what is owed next.</p>}
      {s.error && <Notice tone="crit">{s.error}</Notice>}
      {v.declared ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-signal">{credit ? "Declared. Nothing to pay for this month." : "Declared. The amount has moved to what is owed to the TRA."}</p>
          {v.declaredEntryId && !closed && <Button small variant="ghost" onClick={() => setUndo(true)}>Undo this return</Button>}
        </div>
      ) : v.canDeclare ? (
        <div className="space-y-2">
          <p className="text-sm text-signal">Declaring moves the month&apos;s VAT, and anything left over from before it, to what is owed to the TRA. File the same figures with the TRA.</p>
          <Button variant="primary" busy={s.busy} disabled={loading} onClick={() => s.submit("/books/vat", { id: s.id, month: t.month })}>Declare VAT for {name}</Button>
        </div>
      ) : (v.rate > 0 || v.due !== 0) && <p className="text-sm text-signal">{waiting}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <p className="text-sm">{v.owed < 0 ? "In credit with the TRA" : "VAT owed to the TRA now"}: <strong className="tnum">{formatTzs(Math.abs(v.owed))}</strong></p>
        {v.owed > 0 && <PayInMoney />}
      </div>
      {undo && v.declaredEntryId && <UndoEntry entryId={v.declaredEntryId} title={`Undo the VAT return for ${name}`} onClose={() => setUndo(false)} onDone={() => { setUndo(false); reload(); }}
        message="The return is taken back out of the books and the month can be declared again. This does not change anything already filed with the TRA." />}
    </Card>
  );
}

function Threshold({ info, t }: { info: Info; t: TaxData }) {
  const over = t.turnover12m > t.vatThreshold, registered = t.vat.rate > 0;
  const pct = Math.min(100, Math.floor((t.turnover12m / t.vatThreshold) * 100));
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">VAT registration</h2>
      <div className="max-w-xl space-y-1">
        <div className="flex flex-wrap justify-between gap-x-4 text-sm"><span>Sales over twelve months</span><span className="tnum">{formatTzs(t.turnover12m)} of {formatTzs(t.vatThreshold)}</span></div>
        <div className="h-2 overflow-hidden rounded-full bg-line" role="presentation"><div className={cx("h-full rounded-full", over && !registered ? "bg-crit" : "bg-teal")} style={{ width: `${pct}%` }} /></div>
      </div>
      {over && !registered
        ? <Notice tone="crit">Sales over twelve months are above the registration limit and VAT is off. Registration is compulsory above it: speak to the TRA or your accountant, then set the VAT rate and VRN in <Link href="/settings" className="underline">Settings</Link>.</Notice>
        : <p className="text-sm text-signal">{registered ? "VAT is switched on." : `${pct}% of the limit above which registration is compulsory.`}</p>}
      {info.from.slice(0, 7) > addMonth(t.month, -11) && <p className="text-sm text-signal">Counts sales only from {fmtDay(info.from)}, when the books start. Add earlier sales yourself when judging the limit.</p>}
    </Card>
  );
}

function Income({ info, t, reload }: { info: Info; t: TaxData; reload: () => void }) {
  const i = t.income;
  const [open, setOpen] = useState(false);
  return (
    <Card className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">Income tax</h2>
        <p className="text-sm text-signal">This financial year, {fmtDay(i.from)} to {fmtDay(i.to)}</p>
      </div>
      <Notice tone="teal">An estimate from the profit in the books. Tax adjustments such as capital allowances, disallowed costs and losses brought forward are the accountant&apos;s. This is not a TRA filing.</Notice>
      <dl className="max-w-xl divide-y divide-line">
        <Row label="Profit before tax, so far" value={i.profitBeforeTax} />
        <Row label={`Estimated tax at ${i.ratePercent}%`} value={i.estimate} strong />
        <Row label="Set aside in the books" value={i.provided} />
        <Row label={i.toProvide < 0 ? "Set aside too much by" : "Still to set aside"} value={Math.abs(i.toProvide)} strong />
        <Row label="Paid to the TRA this year" value={i.paid} />
        <Row label={i.owed < 0 ? "Paid ahead" : "Owed to the TRA now"} value={Math.abs(i.owed)} strong />
      </dl>
      <p className="text-xs text-signal">The rate is set in <Link href="/books" className={link}>Accounts &amp; set-up</Link>.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant={i.toProvide !== 0 ? "primary" : "secondary"} onClick={() => setOpen(true)}>{i.toProvide < 0 ? `Reduce by ${formatTzs(-i.toProvide)}` : i.toProvide > 0 ? `Provide ${formatTzs(i.toProvide)}` : "Change what is set aside"}</Button>
        {i.owed > 0 && <PayInMoney />}
      </div>
      {open && <Provide info={info} t={t} onClose={() => setOpen(false)} onDone={() => { setOpen(false); reload(); }} />}
    </Card>
  );
}

function Provide({ info, t, onClose, onDone }: { info: Info; t: TaxData; onClose: () => void; onDone: () => void }) {
  const i = t.income;
  const [date, setDate] = useState(info.closedThrough && i.to.slice(0, 7) <= info.closedThrough ? info.today : i.to);
  const [less, setLess] = useState(i.toProvide < 0);
  const [amount, setAmount] = useState(i.toProvide ? Math.abs(i.toProvide).toLocaleString("en-US") : "");
  const s = useSubmit(onDone);
  function save() {
    const n = parseMoney(amount);
    if (!n) return s.setError("Enter an amount");
    void s.submit("/books/income-tax", { id: s.id, date, amount: less ? -n : n });
  }
  return (
    <Modal title="Set aside income tax" onClose={onClose} sticky={s.busy}>
      <FormShell action="Save" busy={s.busy} error={s.error} onCancel={onClose} onSubmit={save}>
        <p className="text-sm text-signal">This charges the tax against profit and shows it as owed to the TRA. Use your accountant&apos;s figure if it differs.</p>
        <Field label="What to do">{(id) => <Select id={id} value={less ? "less" : "more"} onChange={(e) => setLess(e.target.value === "less")}><option value="more">Set aside more</option><option value="less">Take some back</option></Select>}</Field>
        <Field label="Amount (TZS)">{(id) => <MoneyInput id={id} value={amount} onChange={setAmount} required />}</Field>
        <DateField value={date} onChange={setDate} min={info.closedThrough ? `${addMonth(info.closedThrough, 1)}-01` : info.from} max={info.today} hint="The profit year this belongs to is taken from the date." />
      </FormShell>
    </Modal>
  );
}
