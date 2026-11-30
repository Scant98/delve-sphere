"use client";
// Form pieces shared by the money, suppliers and stock screens.
import { useState, type ReactNode } from "react";
import { LINE_LABEL, LINES, type BooksInfo, type Line, type StockPart, type StockView } from "@/lib/books";
import { api, errMsg, uuid } from "@/lib/client";
import { formatTzs, vatOf } from "@/lib/money";
import { useApi } from "../use-api";
import { Button, Confirm, Field, Input, Modal, Notice, Select } from "../ui";
import { FormShell, MoneyInput, parseMoney, parseQty, useSubmit } from "./bits";

export interface Code { code: string; name: string; line: Line }
/** `n` days after a YYYY-MM-DD date. */
export const shiftDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The first day that can still be written to. */
export function firstOpenDay(info: BooksInfo & { from: string }) {
  if (!info.closedThrough) return info.from;
  const [y, m] = info.closedThrough.split("-").map(Number);
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return next > info.from ? next : info.from;
}

export function Check({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode }) {
  return (
    <label className="flex min-h-11 items-start gap-3 text-sm">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-teal" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}{hint && <span className="block text-xs text-signal">{hint}</span>}</span>
    </label>
  );
}
export function TextField({ label, value, onChange, required, hint, max = 200, type }: { label: string; value: string; onChange: (v: string) => void; required?: boolean; hint?: string; max?: number; type?: string }) {
  return <Field label={label} hint={hint}>{(id, d) => <Input id={id} aria-describedby={d} type={type} value={value} required={required} pattern={required ? ".*\\S.*" : undefined} title={required ? "Cannot be blank" : undefined} maxLength={max} onChange={(e) => onChange(e.target.value)} />}</Field>;
}
export function QtyField({ label, value, onChange, required, hint }: { label: string; value: string; onChange: (v: string) => void; required?: boolean; hint?: string }) {
  return <Field label={label} hint={hint}>{(id, d) => <Input id={id} aria-describedby={d} inputMode="decimal" autoComplete="off" className="tnum" value={value} required={required} onChange={(e) => onChange(e.target.value.replace(",", "."))} />}</Field>;
}
export function MoneyField({ label, value, onChange, required, hint }: { label: string; value: string; onChange: (v: string) => void; required?: boolean; hint?: string }) {
  return <Field label={label} hint={hint}>{(id, d) => <MoneyInput id={id} aria-describedby={d} value={value} onChange={onChange} required={required} />}</Field>;
}

const EVERYDAY: Line[] = ["COST_OF_SALES", "ADMIN_EXPENSES", "STAFF_COSTS", "FINANCE_COSTS"];
/** What money was for, in groups; everyday costs first unless told otherwise. */
export function CodeSelect({ label, codes, value, onChange, hint, first = EVERYDAY }: { label: string; codes: Code[]; value: string; onChange: (code: string) => void; hint?: string; first?: Line[] }) {
  const order = [...first, ...(Object.keys(LINES) as Line[]).filter((l) => !first.includes(l))];
  return (
    <Field label={label} hint={hint}>{(id, d) => (
      <Select id={id} aria-describedby={d} required value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>Choose…</option>
        {order.map((l) => ({ l, cs: codes.filter((c) => c.line === l) })).filter((g) => g.cs.length > 0).map(({ l, cs }) => (
          <optgroup key={l} label={LINE_LABEL[l]}>{cs.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</optgroup>
        ))}
      </Select>
    )}</Field>
  );
}

/** A bank, cash or mobile money account. `spend` warns when it is more than the books say is there. */
export function AccountSelect({ label, accounts, value, onChange, spend }: { label: string; accounts: { code: string; name: string; active: boolean; balance: number }[]; value: string; onChange: (code: string) => void; spend?: number | null }) {
  const a = accounts.find((x) => x.code === value);
  const hint = a && (spend && spend > a.balance ? `That is more than the ${formatTzs(a.balance)} the books say is there. You can still save it.` : `${formatTzs(a.balance)} in it now, by the books`);
  return (
    <Field label={label} hint={hint}>{(id, d) => (
      <Select id={id} aria-describedby={d} required value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>Choose…</option>
        {accounts.filter((x) => x.active).map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
      </Select>
    )}</Field>
  );
}

export function VatCheck({ rate, amount, checked, onChange, label = "The receipt shows VAT we can claim back" }: { rate: number; amount: number | null; checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  const vat = vatOf(amount ?? 0, rate);
  return <Check checked={checked} onChange={onChange} label={label} hint={checked && amount ? `VAT ${formatTzs(vat)} + ${formatTzs(amount - vat)} without VAT` : `${rate}% VAT inside the amount. Needs a fiscal (EFD) receipt with your TIN.`} />;
}

// ---------- goods received with a purchase or a bill ----------
export interface GoodsRow { key: string; itemId: string; qty: string; amount: string }
/** The lines to send, or what is wrong with them. Blank rows are ignored. */
export function parseGoods(rows: GoodsRow[], total: number): StockPart[] | string {
  const parts: StockPart[] = [];
  for (const r of rows) {
    if (!r.itemId && !r.qty && !r.amount) continue;
    const qty = parseQty(r.qty), amount = parseMoney(r.amount);
    if (!r.itemId || !qty || amount === null) return "Each line of goods needs an item, a quantity (like 2 or 1.5) and an amount (0 if it was free)";
    if (parts.some((p) => p.itemId === r.itemId)) return "An item is listed twice in the goods; put it on one line";
    parts.push({ itemId: r.itemId, qty, amount });
  }
  return parts.reduce((t, p) => t + p.amount, 0) > total ? "The goods add up to more than the total" : parts;
}
export function GoodsLines({ rows, onChange, total }: { rows: GoodsRow[]; onChange: (rows: GoodsRow[]) => void; total: number | null }) {
  const { data, error } = useApi<StockView>("/books/stock");
  const items = data?.items.filter((i) => i.active) ?? [];
  const set = (key: string, patch: Partial<GoodsRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const sum = rows.reduce((t, r) => t + (parseMoney(r.amount) ?? 0), 0);
  return (
    <fieldset className="min-w-0 space-y-3 rounded-xl border border-line p-3">
      <legend className="px-1 text-sm font-medium">Goods received (optional)</legend>
      <p className="text-xs text-signal">Adds what arrived to stock on hand. Amounts as on the receipt, VAT included.</p>
      {error ? <Notice tone="crit">{error}</Notice> : data && items.length === 0 ? <p className="text-sm text-signal">No stock items yet. Add them on the Stock page first.</p> : (
        <>
          {rows.map((r, i) => {
            const unit = items.find((x) => x.id === r.itemId)?.unit;
            return (
              <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2">
                <div className="col-span-3"><Select autoFocus={i > 0} aria-label={`Goods ${i + 1}: item`} value={r.itemId} onChange={(e) => set(r.key, { itemId: e.target.value })}>
                  <option value="">Choose an item…</option>{items.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.unit})</option>)}
                </Select></div>
                <Input aria-label={`Goods ${i + 1}: quantity${unit ? ` in ${unit}` : ""}`} placeholder={unit ? `Quantity, ${unit}` : "Quantity"} inputMode="decimal" autoComplete="off" className="tnum" value={r.qty} onChange={(e) => set(r.key, { qty: e.target.value.replace(",", ".") })} />
                <MoneyInput aria-label={`Goods ${i + 1}: amount in TZS`} placeholder="Amount, TZS" value={r.amount} onChange={(v) => set(r.key, { amount: v })} />
                <Button variant="ghost" aria-label={`Remove goods ${i + 1}`} onClick={() => onChange(rows.filter((x) => x.key !== r.key))}>✕</Button>
              </div>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button small disabled={!data || rows.length >= 50} onClick={() => onChange([...rows, { key: uuid(), itemId: "", qty: "", amount: "" }])}>Add goods</Button>
            {sum > 0 && total !== null && <span aria-live="polite" className={sum > total ? "text-xs text-crit" : "text-xs text-signal"}>{formatTzs(sum)} of {formatTzs(total)}</span>}
          </div>
        </>
      )}
    </fieldset>
  );
}

// ---------- taking things back ----------
/** Reverses an entry (and whatever was recorded with it), with a reason. */
export function UndoDialog({ entryId, what, note, onDone, onClose }: { entryId: string; what: string; note?: string; onDone: () => void; onClose: () => void }) {
  const f = useSubmit(onDone);
  const [reason, setReason] = useState("");
  return (
    <Modal title="Undo" onClose={onClose}>
      <FormShell onSubmit={() => f.submit(`/books/entries/${entryId}/reverse`, { id: f.id, reason: reason.trim() })} busy={f.busy} error={f.error} action="Undo it" onCancel={onClose}>
        <p className="text-sm">{what}</p>
        <p className="text-sm text-signal">Nothing is erased: the opposite is recorded beside it, with your name and reason.{note && ` ${note}`}</p>
        <TextField label="Why" required value={reason} onChange={setReason} max={200} hint="For example: entered twice, wrong amount" />
      </FormShell>
    </Modal>
  );
}
export function DeleteDialog({ title, message, path, onDone, onClose }: { title: string; message: string; path: string; onDone: () => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function remove() {
    setBusy(true); setError(null);
    try { await api(path, { method: "DELETE" }); onDone(); } catch (e) { setError(errMsg(e)); setBusy(false); }
  }
  return <Confirm title={title} message={message} action="Delete" busy={busy} error={error} onConfirm={remove} onClose={onClose} />;
}
