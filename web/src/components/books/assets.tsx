"use client";
import Link from "next/link";
import { useState } from "react";
import type { Asset, AssetsView as AssetsData } from "@/lib/books";
import { formatTzs } from "@/lib/money";
import { useApi } from "../use-api";
import { Badge, Button, Card, Confirm, cx, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select } from "../ui";
import { BooksGate, DateField, fmtDay, fmtMonth, FormShell, MoneyInput, num, parseMoney, Stat, Table, Td, Th, useSubmit } from "./bits";
import { MonthSelect, type Info } from "./month-end";

const LIVES = [[36, "3 years: computers, small equipment"], [48, "4 years: kitchen equipment"], [60, "5 years: machinery, vehicles"], [96, "8 years: furniture and fittings"], [120, "10 years: shop fit-out"]] as const;
/** A starting point for each default class; the person can change it. */
const CLASS_LIFE: Record<string, number> = { "1500": 96, "1510": 60, "1520": 48, "1530": 36, "1540": 120, "1550": 60 };
const cls = (name: string) => name.replace(/, at cost$/, "");
const life = (m: number) => (m % 12 === 0 ? `${m / 12} ${m === 12 ? "year" : "years"}` : `${m} months`);
const money = (info: Info) => info.accounts.filter((a) => a.line === "CASH" && a.active);

export function AssetsView() {
  return <BooksGate>{(info, reload) => <Assets info={info} reloadBooks={reload} />}</BooksGate>;
}

function Assets({ info, reloadBooks }: { info: Info; reloadBooks: () => void }) {
  const [month, setMonth] = useState(info.today.slice(0, 7));
  const { data, error, loading, reload } = useApi<AssetsData>(`/books/assets?month=${month}`);
  const [adding, setAdding] = useState(false);
  const [sell, setSell] = useState<Asset | null>(null);
  const [remove, setRemove] = useState<Asset | null>(null);
  const done = () => { setAdding(false); setSell(null); setRemove(null); reload(); reloadBooks(); };
  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const { register: r, ledger: l } = data;
  const off = ([["Cost", r.cost, l.cost], ["Depreciation", r.depreciation, l.depreciation], ["Worth now", r.netBookValue, l.netBookValue]] as const).filter(([, a, b]) => a !== b);
  const assets = [...data.assets].sort((a, b) => Number(!!a.disposedOn) - Number(!!b.disposedOn) || b.boughtOn.localeCompare(a.boughtOn));

  return (
    <>
      <PageHeader title="Assets" sub="Things the business keeps and uses for more than a year. Amounts in TZS." actions={<Button variant="primary" onClick={() => setAdding(true)}>Add asset</Button>} />
      <div className={cx("space-y-5", loading && "opacity-60")} aria-busy={loading}>
        <div className="grid gap-3 sm:grid-cols-3"><Stat label="Cost" value={formatTzs(r.cost)} /><Stat label="Depreciation to date" value={formatTzs(r.depreciation)} /><Stat label="Worth now (net book value)" value={formatTzs(r.netBookValue)} /></div>

        {off.length > 0 && (
          <Notice>
            <p className="font-medium">The register and the books do not agree.</p>
            <ul className="mt-1">{off.map(([name, a, b]) => <li key={name} className="tnum">{name}: register {num(a)}, books {num(b)}, {num(Math.abs(a - b))} apart</li>)}</ul>
            <p className="mt-1">Usually something was bought through Money or a supplier bill, or is in the opening balances, and is not listed here yet. Add it and choose &ldquo;Already in the books&rdquo;.</p>
          </Notice>
        )}

        <Card>
          <h2 className="mb-2 text-lg font-semibold">Register</h2>
          {assets.length === 0 ? <Empty>Nothing here yet. Add the fridges, ovens, furniture and vehicles the business owns.</Empty> : (
            <Table caption="Asset register" head={<><Th>Asset</Th><Th>Bought</Th><Th right>Cost</Th><Th right>Depreciation</Th><Th right>Worth now</Th><Th right>A month</Th><Th><span className="sr-only">Actions</span></Th></>}>
              {assets.map((a) => (
                <tr key={a.id} className={a.disposedOn ? "text-signal" : undefined}>
                  <Td className="min-w-44"><span className="font-medium">{a.name}</span><span className="block text-xs text-signal">{cls(a.className)} · {life(a.months)}</span></Td>
                  <Td className="whitespace-nowrap">{fmtDay(a.boughtOn)}</Td>
                  <Td right>{num(a.cost)}</Td><Td right>{num(a.depreciation)}</Td><Td right strong>{num(a.netBookValue)}</Td><Td right>{a.disposedOn ? "–" : num(a.monthlyCharge)}</Td>
                  <Td right>{a.disposedOn
                    ? <><Badge>{a.proceeds ? "Sold" : "Disposed"}</Badge><span className="block text-xs">{fmtDay(a.disposedOn)}{a.proceeds ? `, for ${num(a.proceeds)}` : ""}</span></>
                    : <Button small variant="ghost" aria-label={`Sell or dispose of ${a.name}`} onClick={() => setSell(a)}>Sell or dispose</Button>}
                    {!a.entryId && !a.disposedOn && a.depreciation === a.openingDepreciation && <Button small variant="ghost" aria-label={`Remove ${a.name} from the register`} onClick={() => setRemove(a)}>Remove</Button>}</Td>
                </tr>
              ))}
            </Table>
          )}
          <p className="mt-3 text-sm text-signal">Entered something wrongly? Purchases, sales and charges are undone from the <Link href="/journal" className="font-medium text-teal-hi underline underline-offset-4">Journal</Link>.</p>
        </Card>

        <Depreciation info={info} data={data} month={month} setMonth={setMonth} loading={loading} onDone={done} />
      </div>
      {adding && <AddAsset info={info} classes={data.classes} onClose={() => setAdding(false)} onDone={done} />}
      {remove && <Remove asset={remove} onClose={() => setRemove(null)} onDone={done} />}
      {sell && <Dispose info={info} asset={sell} onClose={() => setSell(null)} onDone={done} />}
    </>
  );
}

function Remove({ asset, onClose, onDone }: { asset: Asset; onClose: () => void; onDone: () => void }) {
  const s = useSubmit(onDone);
  return <Confirm title={`Remove ${asset.name}?`} message="It comes off the register. Nothing in the books changes." action="Remove" busy={s.busy} error={s.error} onConfirm={() => void s.submit(`/books/assets/${asset.id}`, {}, "DELETE")} onClose={onClose} />;
}

function Depreciation({ info, data, month, setMonth, loading, onDone }: { info: Info; data: AssetsData; month: string; setMonth: (m: string) => void; loading: boolean; onDone: () => void }) {
  const s = useSubmit(onDone);
  const ready = data.month === month && !loading;
  const closed = !!info.closedThrough && month <= info.closedThrough;
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-xl"><h2 className="text-lg font-semibold">Monthly depreciation</h2><p className="text-sm text-signal">Each asset&apos;s cost is spread evenly over its life, a full month from the month it was bought. Charge it once a month, in order.</p></div>
        <MonthSelect info={info} value={month} onChange={(m) => { s.setError(null); setMonth(m); }} />
      </div>
      {s.error && <Notice tone="crit">{s.error}</Notice>}
      {data.month !== month ? <Loading /> : data.due.length === 0 ? (
        <Empty>{data.charged > 0 ? `${fmtMonth(month)} is charged: ${formatTzs(data.charged)}.` : `Nothing to charge for ${fmtMonth(month)}.`}</Empty>
      ) : (
        <>
          {data.charged > 0 && <p className="text-sm text-signal">{formatTzs(data.charged)} is already charged for this month. Still to charge:</p>}
          <Table caption={`Depreciation to charge for ${fmtMonth(month)}`} head={<><Th>Asset</Th><Th right>Charge</Th></>}>
            {data.due.map((d) => <tr key={d.assetId}><Td>{d.name}</Td><Td right>{num(d.amount)}</Td></tr>)}
            <tr><Td strong>Total</Td><Td right strong>{num(data.dueTotal)}</Td></tr>
          </Table>
          {closed ? <p className="text-sm text-signal">{fmtMonth(month)} is closed, so nothing more can be charged to it.</p>
            : <Button variant="primary" busy={s.busy} disabled={!ready} onClick={() => s.submit("/books/depreciation", { id: s.id, month })}>Charge {formatTzs(data.dueTotal)} for {fmtMonth(month)}</Button>}
        </>
      )}
    </Card>
  );
}

function AddAsset({ info, classes, onClose, onDone }: { info: Info; classes: AssetsData["classes"]; onClose: () => void; onDone: () => void }) {
  const first = classes[0]?.code ?? "";
  const [f, setF] = useState({ name: "", code: first, cost: "", residual: "", boughtOn: info.today, life: String(CLASS_LIFE[first] ?? 60), months: "", account: "", opening: "" });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));
  const s = useSubmit(onDone);
  const cost = parseMoney(f.cost) ?? 0, residual = parseMoney(f.residual) ?? 0, old = !f.account && f.boughtOn < info.from, opening = old ? parseMoney(f.opening) ?? 0 : 0;
  const months = f.life === "other" ? Number(f.months) : Number(f.life);
  const spread = cost - residual - opening;
  const monthly = Number.isInteger(months) && months > 0 && cost > residual ? Math.ceil((cost - residual) / months) : 0;
  function save() {
    if (!cost) return s.setError("Enter what it cost");
    if (residual >= cost) return s.setError("What it will be worth at the end must be less than it cost");
    if (!Number.isInteger(months) || months < 1) return s.setError("Enter how many months it will last");
    if (spread < 0) return s.setError("Depreciation to date is more than there is to depreciate");
    void s.submit("/books/assets", { id: s.id, name: f.name.trim(), code: f.code, cost, residual, boughtOn: f.boughtOn, months, openingDepreciation: opening, account: f.account || null });
  }
  return (
    <Modal title="Add asset" onClose={onClose} sticky wide>
      <FormShell action="Add asset" busy={s.busy} error={s.error} onCancel={onClose} onSubmit={save}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="What it is">{(id) => <Input id={id} value={f.name} onChange={(e) => set({ name: e.target.value })} required maxLength={80} placeholder="Display fridge" />}</Field>
          <Field label="Class">{(id) => <Select id={id} value={f.code} required onChange={(e) => set({ code: e.target.value, ...(CLASS_LIFE[e.target.value] && f.life !== "other" ? { life: String(CLASS_LIFE[e.target.value]) } : {}) })}>{classes.map((c) => <option key={c.code} value={c.code}>{cls(c.name)}</option>)}</Select>}</Field>
          <Field label="What it cost (TZS)">{(id) => <MoneyInput id={id} value={f.cost} onChange={(cost) => set({ cost })} required />}</Field>
          <Field label="Worth at the end (TZS)" hint="Leave blank if it will be worth nothing.">{(id, d) => <MoneyInput id={id} aria-describedby={d} value={f.residual} onChange={(residual) => set({ residual })} placeholder="0" />}</Field>
          <DateField label="Bought on" value={f.boughtOn} onChange={(boughtOn) => set({ boughtOn })} min={f.account ? info.from : undefined} max={info.today} />
          <Field label="How long it will last">{(id) => <Select id={id} value={f.life} onChange={(e) => set({ life: e.target.value })}>{LIVES.map(([m, t]) => <option key={m} value={m}>{t}</option>)}<option value="other">Another number of months</option></Select>}</Field>
          {f.life === "other" && <Field label="Months">{(id) => <Input id={id} inputMode="numeric" value={f.months} onChange={(e) => set({ months: e.target.value.replace(/\D/g, "").slice(0, 4) })} required />}</Field>}
          <Field label="How was it paid?" hint={f.account ? (info.vatRatePercent > 0 ? "To reclaim VAT on it, record it in Money or Suppliers first, then add it here as already in the books." : "The payment is posted from this account.") : "In the opening balances, on a supplier bill, or recorded in Money. Nothing is posted again."}>
            {(id, d) => <Select id={id} aria-describedby={d} value={f.account} onChange={(e) => set({ account: e.target.value })}><option value="">Already in the books</option>{money(info).map((a) => <option key={a.code} value={a.code}>Paid now from {a.name}</option>)}</Select>}
          </Field>
          {old && <Field label="Depreciation to date (TZS)" hint={`What was already charged before the books started on ${fmtDay(info.from)}.`}>{(id, d) => <MoneyInput id={id} aria-describedby={d} value={f.opening} onChange={(opening) => set({ opening })} placeholder="0" />}</Field>}
        </div>
        {monthly > 0 && spread > 0 && <p className="text-sm text-signal" aria-live="polite">That is <strong className="tnum text-mist">{formatTzs(monthly)}</strong> a month until {formatTzs(spread)} is used up.</p>}
      </FormShell>
    </Modal>
  );
}

function Dispose({ info, asset, onClose, onDone }: { info: Info; asset: Asset; onClose: () => void; onDone: () => void }) {
  const [date, setDate] = useState(info.today);
  const [got, setGot] = useState("");
  const accounts = money(info);
  const [account, setAccount] = useState(accounts[0]?.code ?? "");
  const s = useSubmit(onDone);
  const proceeds = parseMoney(got) ?? 0, gain = proceeds - asset.netBookValue;
  return (
    <Modal title={`Sell or dispose of ${asset.name}`} onClose={onClose} sticky={s.busy}>
      <FormShell action={proceeds ? "Record sale" : "Record disposal"} busy={s.busy} error={s.error} onCancel={onClose}
        onSubmit={() => s.submit(`/books/assets/${asset.id}/dispose`, { id: s.id, date, proceeds, ...(proceeds ? { account } : {}) })}>
        <p className="text-sm text-signal">Nothing is depreciated in the month something goes, and earlier months must be charged first. If that month is already charged, undo the charge from the <Link href="/journal" className="text-teal-hi underline underline-offset-4">Journal</Link>.</p>
        <DateField value={date} onChange={setDate} min={asset.boughtOn > info.from ? asset.boughtOn : info.from} max={info.today} />
        <Field label="Money received (TZS)" hint="Leave blank if it was thrown away, lost or given away.">{(id, d) => <MoneyInput id={id} aria-describedby={d} value={got} onChange={setGot} placeholder="0" />}</Field>
        {proceeds > 0 && <Field label="Into">{(id) => <Select id={id} value={account} required onChange={(e) => setAccount(e.target.value)}>{accounts.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</Select>}</Field>}
        <dl className="space-y-1 rounded-xl bg-raised px-3 py-2 text-sm" aria-live="polite">
          <div className="flex justify-between gap-4"><dt className="text-signal">Worth in the books now</dt><dd className="tnum">{formatTzs(asset.netBookValue)}</dd></div>
          <div className="flex justify-between gap-4 font-semibold"><dt>{gain > 0 ? "Gain" : gain < 0 ? "Loss" : "No gain or loss"}</dt><dd className={cx("tnum", gain < 0 && "text-warn")}>{formatTzs(Math.abs(gain))}</dd></div>
        </dl>
      </FormShell>
    </Modal>
  );
}
