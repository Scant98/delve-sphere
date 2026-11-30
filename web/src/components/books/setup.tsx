"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { Account, BooksInfo, PayrollCharges } from "@/lib/books";
import { useStore } from "../store";
import { Button, Card, cx, Field, Input, Notice, Select, Toggle } from "../ui";
import { DateField, fmtDay, FormShell, MoneyInput, num, parseMoney, useSubmit } from "./bits";

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, i, 1)).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }));
function MonthSelect({ value, onChange, disabled }: { value: number; onChange: (m: number) => void; disabled?: boolean }) {
  return <Field label="Financial year ends in" hint="December for most businesses.">{(id, d) => <Select id={id} aria-describedby={d} disabled={disabled} value={value} onChange={(e) => onChange(Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</Select>}</Field>;
}

// ---------- opening balances ----------
/** MoneyInput only types positives; a negative loaded from the server is kept as it was. */
const amountOf = (s = "") => (s.startsWith("-") ? -(parseMoney(s.slice(1)) ?? 0) : parseMoney(s) ?? 0);
/** Worth to the owner: what is owned adds, what is owed takes away; contra accounts run the other way. */
const worth = (a: Account, n: number) => (a.type === "ASSET" ? n : -n) * (a.contra ? -1 : 1);

export function SetupForm({ info, onDone }: { info: BooksInfo; onDone: () => void }) {
  const s = useSubmit(onDone);
  const [from, setFrom] = useState(info.from ?? info.suggestedFrom);
  const [yearEndMonth, setYearEnd] = useState(info.yearEndMonth);
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(info.opening.map((o) => [o.code, o.amount.toLocaleString("en-US")])));

  const open = info.accounts.filter((a) => (a.active || v[a.code]) && a.type !== "INCOME" && a.type !== "EXPENSE" && a.line !== "EQUITY_RETAINED" && a.code !== "2050");
  const pick = (f: (a: Account) => boolean) => open.filter(f);
  const loan = (a: Account) => a.line === "NON_CURRENT_LIABILITIES" || a.code === "2060";
  const equipment = pick((a) => a.line === "NON_CURRENT_ASSETS" && !a.contra);
  const depOf = (a: Account) => open.find((d) => d.contra && d.line === "NON_CURRENT_ASSETS" && d.code === String(Number(a.code) + 5));
  const retained = open.reduce((t, a) => t + worth(a, amountOf(v[a.code])), 0);
  const overWorn = equipment.find((a) => { const d = depOf(a); return d && amountOf(v[d.code]) > amountOf(v[a.code]); });

  const input = (a: Account, label?: string) => <MoneyInput id={`open-${a.code}`} aria-label={label} className="text-right" placeholder="0" value={v[a.code] ?? ""} onChange={(x) => setV((p) => ({ ...p, [a.code]: x }))} />;
  const list = (title: string, accounts: Account[], hint?: string) => accounts.length > 0 && (
    <fieldset>
      <legend className="font-medium">{title}</legend>
      {hint && <p className="text-xs text-signal">{hint}</p>}
      <ul className="mt-2 space-y-2">{accounts.map((a) => <li key={a.code} className="grid grid-cols-[1fr_9.5rem] items-center gap-3 sm:grid-cols-[1fr_12rem]"><label htmlFor={`open-${a.code}`} className="text-sm">{a.name}{a.contra && a.type === "LIABILITY" ? " (to claim back)" : ""}</label>{input(a)}</li>)}</ul>
    </fieldset>
  );

  return (
    <Card className="max-w-3xl">
      <FormShell action={info.from ? "Save opening balances" : "Start the books"} busy={s.busy} error={s.error}
        onSubmit={() => s.submit("/books/setup", { from, yearEndMonth, balances: open.map((a) => ({ code: a.code, amount: amountOf(v[a.code]) })).filter((b) => b.amount !== 0) })}>
        {info.from && <Notice>Saving replaces the opening balances and posts the sales again from the start date. Nothing else is touched.</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <DateField label="Books start on" value={from} max={info.today} onChange={setFrom}
            hint={info.from ? "Cannot be moved past entries already posted." : "Filled in with the month of your first sale. Sales from this day post themselves; anything before is in the balances below."} />
          <MonthSelect value={yearEndMonth} onChange={setYearEnd} />
        </div>
        <p className="text-sm text-signal">Below, enter what the business had and owed at the start of {from ? fmtDay(from) : "that day"}, before any sales that day. Amounts in TZS. Leave the rest empty; you can come back and change these until a month is closed.</p>

        <Section title="What you have">
          {list("Money", pick((a) => a.line === "CASH"), "Count the cash and read the bank and mobile money balances. If the bank is overdrawn, enter it under loans.")}
          {list("Stock", pick((a) => a.line === "INVENTORY"), "At what you paid for it, without VAT if you claim it back.")}
          {list("Owed to you and paid ahead", pick((a) => a.line === "RECEIVABLES" || a.line === "CURRENT_ASSETS"))}
          <fieldset>
            <legend className="font-medium">Equipment</legend>
            <p className="text-xs text-signal">What it cost, and how much of that has already been written off. List each item on Assets afterwards.</p>
            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-[1fr_10rem_10rem]">
              <span className="hidden sm:block" /><span className="text-xs text-signal">Cost</span><span className="text-xs text-signal">Depreciation to date</span>
              {equipment.map((a) => {
                const d = depOf(a), name = a.name.replace(/,\s*at cost$/i, "");
                return <div key={a.code} className="contents"><span className="col-span-2 self-center text-sm sm:col-span-1" aria-hidden="true">{name}</span>{input(a, `${name}, cost`)}{d ? input(d, `${name}, depreciation to date`) : <span />}</div>;
              })}
            </div>
            {overWorn && <p role="alert" className="mt-2 text-sm text-crit">{overWorn.name.replace(/,\s*at cost$/i, "")}: depreciation is more than the cost.</p>}
          </fieldset>
        </Section>

        <Section title="What you owe">
          {list("Suppliers and unpaid costs", pick((a) => a.line === "CURRENT_LIABILITIES" && !loan(a) && !a.code.startsWith("21")), "Enter each unpaid bill on Suppliers afterwards, marked as already in the opening balances.")}
          {list("Loans", pick(loan))}
          {list("Taxes and staff deductions", pick((a) => a.line === "CURRENT_LIABILITIES" && a.code.startsWith("21")))}
        </Section>

        <Section title="Owner">
          {list("Capital", pick((a) => a.type === "EQUITY"), "What the owner has put in, and taken out if you track it. The rest is worked out below.")}
        </Section>

        <div role="status" className="rounded-xl border border-line bg-raised px-3 py-2">
          <p className="flex flex-wrap justify-between gap-x-4 font-semibold"><span>Retained earnings (balancing figure)</span><span className={cx("tnum", retained < 0 && "text-crit")}>TZS {num(retained)}</span></p>
          <p className="text-xs text-signal">What you have, less what you owe and the capital: the profit kept in the business so far{retained < 0 ? ". In brackets it is a loss; check nothing is missing" : ""}.</p>
        </div>
      </FormShell>
    </Card>
  );
}
const Section = ({ title, children }: { title: string; children: ReactNode }) => <section className="space-y-5 border-t border-line pt-4"><h2 className="text-lg font-semibold">{title}</h2>{children}</section>;

// ---------- settings ----------
const CHARGES: [keyof PayrollCharges, string, string][] = [
  ["paye", "PAYE", "Income tax taken from pay, for TRA"], ["nssf", "NSSF", "10% from the employee and 10% from the business"],
  ["wcf", "WCF", "0.5% paid by the business"], ["sdl", "SDL", "3.5% paid by the business, with 10 staff or more"],
];
export function BooksSettings({ info, owner, reload }: { info: BooksInfo; owner: boolean; reload: () => void }) {
  const { business } = useStore();
  const [saved, setSaved] = useState(false);
  const s = useSubmit(() => { setSaved(true); reload(); });
  const [yearEndMonth, setYearEnd] = useState(info.yearEndMonth);
  const [tax, setTax] = useState(String(info.incomeTaxPercent));
  const [payroll, setPayroll] = useState(info.payroll);
  const rate = info.vatRatePercent;
  const fields = (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <MonthSelect disabled={!owner || !!info.closedThrough} value={yearEndMonth} onChange={(m) => { setYearEnd(m); setSaved(false); }} />
        <Field label="Income tax (% of profit)" hint="Used for the estimate on Tax. 30% for companies in Tanzania.">{(id, d) => <Input id={id} aria-describedby={d} disabled={!owner} required inputMode="numeric" pattern="[0-5]?\d|60" title="A whole number from 0 to 60" maxLength={2} value={tax} onChange={(e) => { setTax(e.target.value.replace(/\D/g, "")); setSaved(false); }} />}</Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Charged on pay</legend>
        <ul className="grid gap-2 sm:grid-cols-2">
          {CHARGES.map(([k, label, what]) => (
            <li key={k} className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
              <span className="text-sm font-medium">{label}<span className="block text-xs font-normal text-signal">{what}</span></span>
              <Toggle disabled={!owner} checked={payroll[k]} label={label} onChange={(on) => { setPayroll((p) => ({ ...p, [k]: on })); setSaved(false); }} />
            </li>
          ))}
        </ul>
      </fieldset>
    </>
  );
  return (
    <div className="max-w-3xl space-y-4">
      <Notice tone={rate > 0 && !business?.vrn ? "warn" : "teal"}>
        {rate > 0 ? `${rate}% VAT is taken out of every sale${business?.vrn ? "." : ", and no VRN is saved."} If the business is not VAT registered, set the VAT rate to 0 in ` : "VAT is off: sales are kept whole. If the business is VAT registered, set the rate in "}
        <Link href="/settings" className="font-medium underline">Settings</Link>.
      </Notice>
      <Card>
        <p className="mb-4 text-sm text-signal">Books start on {info.from && fmtDay(info.from)}.{owner ? "" : " Only the owner can change these."}</p>
        {owner ? (
          <FormShell action="Save" busy={s.busy} error={s.error} onSubmit={() => { setSaved(false); s.submit("/books", { yearEndMonth, incomeTaxPercent: Number(tax), payroll }, "PATCH"); }}>
            {fields}
            {saved && <Notice tone="teal">Saved.</Notice>}
          </FormShell>
        ) : <div className="space-y-4">{fields}</div>}
      </Card>
    </div>
  );
}

export function Started({ onClose }: { onClose: () => void }) {
  return (
    <Notice tone="teal">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>Saved. Sales from the start date are in the books. <Link href="/statements" className="font-medium underline">See the statements</Link>.</p>
        <Button small variant="ghost" onClick={onClose}>Close</Button>
      </div>
    </Notice>
  );
}
