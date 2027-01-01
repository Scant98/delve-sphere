"use client";
import { useState } from "react";
import type { Bill, BooksInfo, Supplier, SuppliersView as View } from "@/lib/books";
import { uuid } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { useApi } from "../use-api";
import { Amount, Figures, Status, TEXT_LINK } from "../office-bits";
import { Button, Card, cx, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select } from "../ui";
import { Act, BooksGate, DateField, fmtDay, FormShell, num, parseMoney, Row, Sub, SwitchRow, Table, Tabs, Td, Th, useSubmit } from "./bits";
import { AccountSelect, Check, CodeSelect, DeleteDialog, firstOpenDay, GoodsLines, MoneyField, parseGoods, shiftDay, TextField, UndoDialog, VatCheck, type GoodsRow } from "./stock-parts";

type Info = BooksInfo & { from: string };
const isLate = (b: Bill, today: string) => b.owed > 0 && !!b.dueDate && b.dueDate < today;
const billName = (b: Bill) => `${b.supplierName}, bill ${b.number}`;
const Phone = ({ n }: { n: string }) => <a className={`${TEXT_LINK} inline-flex min-h-11 items-center`} href={`tel:${n.replace(/[^\d+]/g, "")}`}>{n}</a>;

export function SuppliersView() {
  return <BooksGate>{(info, reload) => <Suppliers info={info} reloadInfo={reload} />}</BooksGate>;
}

type Dialog =
  | { kind: "supplier"; supplier?: Supplier } | { kind: "bill"; supplierId?: string } | { kind: "pay" | "details"; billId: string }
  | { kind: "undo"; entryId: string; what: string } | { kind: "delete"; bill: Bill };
const TABS = [["bills", "Bills"], ["suppliers", "Suppliers"]] as const;

function Suppliers({ info, reloadInfo }: { info: Info; reloadInfo: () => void }) {
  const { data, error, reload } = useApi<View>("/books/suppliers");
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("bills");
  const [unpaid, setUnpaid] = useState(true);
  const [who, setWho] = useState("");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const open = (d: Dialog) => { setSaved(null); setDialog(d); };
  const close = () => setDialog(null);
  const done = (msg: string) => () => { setDialog(null); setSaved(msg); reload(); reloadInfo(); };
  const overdue = data.suppliers.reduce((t, s) => t + s.overdue, 0);
  const bills = data.bills.filter((b) => (!unpaid || b.owed > 0) && (!who || b.supplierId === who));
  const current = dialog?.kind === "pay" || dialog?.kind === "details" ? data.bills.find((b) => b.id === dialog.billId) : undefined;
  const ages = [["Up to 30 days", data.aging.d30], ["31 to 60 days", data.aging.d60], ["61 to 90 days", data.aging.d90], ["Over 90 days", data.aging.over]] as const;

  return (
    <>
      <PageHeader title="Suppliers" sub="Who you buy from, and what is owed to them" actions={<>
        <Button onClick={() => open({ kind: "supplier" })}>Add supplier</Button>
        <Button variant="primary" disabled={!data.suppliers.some((s) => s.active)} onClick={() => open({ kind: "bill", supplierId: who || undefined })}>New bill</Button>
      </>} />
      <div className="space-y-5">
        {saved && <Notice tone="teal">{saved}</Notice>}
        {data.ledger !== data.aging.total && (
          <Notice>
            The bills here add up to {formatTzs(data.aging.total)}, but the books say {formatTzs(data.ledger)} is owed to suppliers: {formatTzs(Math.abs(data.ledger - data.aging.total))} {data.ledger > data.aging.total ? "has no bill behind it. Enter the bills that were already owed when the books started." : "more in bills than in the books. Check the opening balance for suppliers, or an opening bill entered too high."}
          </Notice>
        )}
        <Figures items={[
          { label: "Owed to suppliers", value: <Amount n={data.aging.total} /> },
          { label: "Past its due date", value: <Amount n={overdue} className={overdue > 0 ? "text-crit" : undefined} /> },
        ]} />
        <Card>
          <h2 className="mb-3 text-sm text-signal">How old the bills are (TZS)</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4">
            {ages.map(([label, n], i) => <div key={label}><dt className="text-xs text-signal">{label}</dt><dd className={cx("tnum mt-0.5 font-semibold", n > 0 && i > 1 && (i === 3 ? "text-crit" : "text-warn"))}>{num(n)}</dd></div>)}
          </dl>
        </Card>

        <Tabs tabs={TABS} value={tab} onChange={setTab} />
        {tab === "bills" ? (
          <Card>
            <div className="mb-4 grid gap-2 sm:grid-cols-[15rem_11rem]">
              <Select aria-label="Supplier" value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="">All suppliers</option>{data.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
              <Select aria-label="Which bills" value={unpaid ? "unpaid" : "all"} onChange={(e) => setUnpaid(e.target.value === "unpaid")}>
                <option value="unpaid">Still owed</option><option value="all">All bills</option>
              </Select>
            </div>
            {bills.length === 0 ? <Empty>{data.suppliers.length === 0 ? "Add a supplier first, then the bills they send." : unpaid ? "Nothing is owed here." : "No bills yet."}</Empty> : (
              <Table caption="Bills" head={<><Th>Bill</Th><Th wide>Date</Th><Th wide>Due</Th><Th right wide>Amount</Th><Th right>Owed, TZS</Th><Th><span className="sr-only">Actions</span></Th></>}>
                {bills.map((b) => (
                  <tr key={b.id}>
                    <Td><span className="font-medium">{b.supplierName}</span><Sub>{b.number} · {b.opening ? "owed when the books started" : b.codeName}</Sub>
                      <Sub narrow>{fmtDay(b.date)}, for {num(b.amount)}{b.dueDate && `, due ${fmtDay(b.dueDate)}`}</Sub>{isLate(b, info.today) && <span className="lg:hidden print:hidden"><Status tone="crit">Late</Status></span>}</Td>
                    <Td wide className="whitespace-nowrap">{fmtDay(b.date)}</Td>
                    <Td wide className="whitespace-nowrap">{b.dueDate ? fmtDay(b.dueDate) : "–"}{isLate(b, info.today) && <span className="block"><Status tone="crit">Late</Status></span>}</Td>
                    <Td right wide>{num(b.amount)}</Td>
                    <Td right strong>{b.owed > 0 ? num(b.owed) : <Status tone="teal">Paid</Status>}</Td>
                    <Act>
                      {b.owed > 0 && <Button small className="max-sm:mr-3" aria-label={`Pay ${billName(b)}`} onClick={() => open({ kind: "pay", billId: b.id })}>Pay</Button>}
                      <Button small variant="ghost" aria-label={`Details of ${billName(b)}`} onClick={() => open({ kind: "details", billId: b.id })}>Details</Button>
                    </Act>
                  </tr>
                ))}
              </Table>
            )}
            {!unpaid && <p className="mt-3 text-xs text-signal">Every unpaid bill and the 100 newest paid ones.</p>}
          </Card>
        ) : data.suppliers.length === 0 ? <Empty>No suppliers yet.</Empty> : (
          <Card>
            <Table caption="Suppliers" head={<><Th>Supplier</Th><Th wide>Phone</Th><Th right>Owed</Th><Th right>Late, TZS</Th><Th><span className="sr-only">Actions</span></Th></>}>
              {data.suppliers.map((s) => (
                <tr key={s.id}>
                  <Td><span className="font-medium">{s.name}</span>{!s.active && <span className="block"><Status tone="neutral">Retired</Status></span>}{s.tin && <Sub>TIN {s.tin}</Sub>}{s.phone && <Sub narrow><Phone n={s.phone} /></Sub>}</Td>
                  <Td wide className="whitespace-nowrap">{s.phone ? <Phone n={s.phone} /> : "–"}</Td>
                  <Td right strong>{num(s.owed)}</Td>
                  <Td right className={s.overdue > 0 ? "text-crit" : undefined}>{num(s.overdue)}</Td>
                  <Act>
                    <Button small variant="ghost" aria-label={`Bills from ${s.name}`} onClick={() => { setWho(s.id); setUnpaid(false); setTab("bills"); }}>Bills</Button>
                    <Button small variant="ghost" aria-label={`Edit ${s.name}`} onClick={() => open({ kind: "supplier", supplier: s })}>Edit</Button>
                  </Act>
                </tr>
              ))}
            </Table>
          </Card>
        )}
      </div>

      {dialog?.kind === "supplier" && <SupplierForm supplier={dialog.supplier} onDone={done("Supplier saved.")} onClose={close} />}
      {dialog?.kind === "bill" && <BillForm info={info} view={data} supplierId={dialog.supplierId} onDone={done("Bill saved.")} onClose={close} />}
      {dialog?.kind === "pay" && current && <PayForm info={info} bill={current} onDone={done("Payment saved.")} onClose={close} />}
      {dialog?.kind === "details" && current && (
        <BillDetails bill={current} info={info} onClose={close} onPay={() => open({ kind: "pay", billId: current.id })}
          onUndo={(entryId, what) => open({ kind: "undo", entryId, what })} onDelete={() => open({ kind: "delete", bill: current })} />
      )}
      {dialog?.kind === "undo" && <UndoDialog entryId={dialog.entryId} what={dialog.what} onDone={done("Undone.")} onClose={close} />}
      {dialog?.kind === "delete" && <DeleteDialog title="Delete opening bill" message={`Delete ${billName(dialog.bill)} for ${formatTzs(dialog.bill.amount)}? It only takes it off this list; the opening balance stays as it is.`} path={`/books/bills/${dialog.bill.id}`} onDone={done("Bill deleted.")} onClose={close} />}
    </>
  );
}

function SupplierForm({ supplier, onDone, onClose }: { supplier?: Supplier; onDone: () => void; onClose: () => void }) {
  const f = useSubmit(onDone);
  const [newId] = useState(uuid);
  const [name, setName] = useState(supplier?.name ?? "");
  const [phone, setPhone] = useState(supplier?.phone ?? "");
  const [tin, setTin] = useState(supplier?.tin ?? "");
  const [active, setActive] = useState(supplier?.active ?? true);
  return (
    <Modal title={supplier ? "Edit supplier" : "Add supplier"} onClose={onClose}>
      <FormShell busy={f.busy} error={f.error} action="Save" onCancel={onClose}
        onSubmit={() => f.submit(`/books/suppliers/${supplier?.id ?? newId}`, { name: name.trim(), phone: phone.trim(), tin: tin.trim(), active }, "PUT")}>
        <TextField label="Name" required max={80} value={name} onChange={setName} />
        <TextField label="Phone (optional)" type="tel" max={30} value={phone} onChange={setPhone} />
        <TextField label="TIN (optional)" max={30} value={tin} onChange={setTin} hint="On their invoices" />
        {supplier && <SwitchRow label="Still buying from them" checked={active} onChange={setActive} />}
      </FormShell>
    </Modal>
  );
}

function BillForm({ info, view, supplierId, onDone, onClose }: { info: Info; view: View; supplierId?: string; onDone: () => void; onClose: () => void }) {
  const f = useSubmit(onDone);
  const suppliers = view.suppliers.filter((s) => s.active);
  const lastOpening = shiftDay(info.from, -1);
  const [supplier, setSupplier] = useState(suppliers.some((s) => s.id === supplierId) ? supplierId! : suppliers.length === 1 ? suppliers[0].id : "");
  const [number, setNumber] = useState("");
  const [date, setDate] = useState(info.today);
  const [due, setDue] = useState("");
  const [code, setCode] = useState(view.billCodes.some((c) => c.code === "5000") ? "5000" : "");
  const [amount, setAmount] = useState("");
  const [vat, setVat] = useState(false);
  const [opening, setOpening] = useState(false);
  const [memo, setMemo] = useState("");
  const [goods, setGoods] = useState<GoodsRow[]>([]);
  const n = parseMoney(amount), picked = view.billCodes.find((c) => c.code === code);
  const canVat = info.vatRatePercent > 0 && !opening && !!picked, canGoods = !opening && picked?.line === "COST_OF_SALES";

  function submit() {
    if (!n) return f.setError("Enter the amount");
    const stock = canGoods ? parseGoods(goods, n) : [];
    if (typeof stock === "string") return f.setError(stock);
    f.submit("/books/bills", {
      id: f.id, supplierId: supplier, number: number.trim(), date, amount: n, code,
      ...(due ? { dueDate: due } : {}), ...(memo.trim() ? { memo: memo.trim() } : {}), ...(opening ? { opening: true } : {}),
      ...(canVat && vat ? { vat: true } : {}), ...(stock.length ? { stock } : {}),
    });
  }
  return (
    <Modal title="New bill" onClose={onClose} wide sticky>
      <FormShell onSubmit={submit} busy={f.busy} error={f.error} action="Save bill" onCancel={onClose}>
        <p className="text-sm text-signal">For something to pay later. If you paid on the spot, use Money out instead.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier">{(id) => <Select id={id} required value={supplier} onChange={(e) => setSupplier(e.target.value)}><option value="" disabled>Choose…</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}</Field>
          <TextField label="Bill or invoice number" required max={40} value={number} onChange={setNumber} />
          <DateField label="Bill date" value={date} onChange={setDate} min={opening ? undefined : firstOpenDay(info)} max={opening ? lastOpening : info.today} />
          <Field label="Pay by (optional)">{(id) => <Input id={id} type="date" min={date || undefined} value={due} onChange={(e) => setDue(e.target.value)} />}</Field>
          {!(opening && code) && <CodeSelect label="What it is for" codes={view.billCodes} value={code} onChange={setCode} hint={picked?.line === "NON_CURRENT_ASSETS" ? "Equipment you keep for years. Then add it on the Assets page, as already in the books." : undefined} />}
          <MoneyField label={opening ? "Still owed on it (TZS)" : "Amount on the bill (TZS)"} required value={amount} onChange={setAmount} />
        </div>
        <TextField label="Note (optional)" value={memo} onChange={setMemo} />
        <Check checked={opening} onChange={(v) => { setOpening(v); setDate(v ? lastOpening : info.today); }} label="Already owed when the books started"
          hint={`For bills from before ${fmtDay(info.from)}. It is part of the opening balance already, so it is only listed here to be paid.`} />
        {canVat && <VatCheck rate={info.vatRatePercent} amount={n} checked={vat} onChange={setVat} label="The bill shows VAT we can claim back" />}
        {canGoods && <GoodsLines rows={goods} onChange={setGoods} total={n} />}
      </FormShell>
    </Modal>
  );
}

function PayForm({ info, bill, onDone, onClose }: { info: Info; bill: Bill; onDone: () => void; onClose: () => void }) {
  const f = useSubmit(onDone);
  const accounts = info.accounts.filter((a) => a.line === "CASH");
  const first = firstOpenDay(info);
  const [amount, setAmount] = useState(bill.owed.toLocaleString("en-US"));
  const [date, setDate] = useState(info.today);
  const [account, setAccount] = useState(accounts.find((a) => a.active)?.code ?? "");
  const n = parseMoney(amount);
  function submit() {
    if (!n) return f.setError("Enter the amount");
    if (n > bill.owed) return f.setError(`Only ${formatTzs(bill.owed)} is owed on this bill`);
    f.submit(`/books/bills/${bill.id}/payments`, { id: f.id, date, account, amount: n });
  }
  return (
    <Modal title="Pay bill" onClose={onClose}>
      <FormShell onSubmit={submit} busy={f.busy} error={f.error} action="Save payment" onCancel={onClose}>
        <p className="font-medium">{billName(bill)}<span className="block text-sm font-normal text-signal">{formatTzs(bill.owed)} owed of {formatTzs(bill.amount)}</span></p>
        <MoneyField label="Amount paid (TZS)" required value={amount} onChange={setAmount} hint={n && n < bill.owed ? `${formatTzs(bill.owed - n)} will still be owed` : undefined} />
        <AccountSelect label="Paid from" accounts={accounts} value={account} onChange={setAccount} spend={n} />
        <DateField label="Paid on" value={date} onChange={setDate} min={bill.date > first ? bill.date : first} max={info.today} />
      </FormShell>
    </Modal>
  );
}

function BillDetails({ bill: b, info, onClose, onPay, onUndo, onDelete }: { bill: Bill; info: Info; onClose: () => void; onPay: () => void; onUndo: (entryId: string, what: string) => void; onDelete: () => void }) {
  const accountName = (code: string) => info.accounts.find((a) => a.code === code)?.name ?? code;
  const rows: [string, string][] = [
    ["Bill date", fmtDay(b.date)], ["Pay by", b.dueDate ? fmtDay(b.dueDate) : "Not set"], ["For", b.opening ? "Owed when the books started" : b.codeName],
    ["Amount", formatTzs(b.amount)], ...(b.vat ? [["VAT to claim back", formatTzs(b.vat)] as [string, string]] : []), ["Paid", formatTzs(b.paid)], ["Owed", formatTzs(b.owed)],
    ...(b.memo ? [["Note", b.memo] as [string, string]] : []),
  ];
  return (
    <Modal title={billName(b)} onClose={onClose}>
      <div className="space-y-4">
        <dl className="divide-y divide-line *:py-2">{rows.map(([k, v]) => <Row key={k} label={k} strong={k === "Owed"}>{v}</Row>)}</dl>
        <div>
          <h3 className="mb-1 font-medium">Payments</h3>
          {b.payments.length === 0 ? <p className="text-sm text-signal">None yet.</p> : (
            <ul className="divide-y divide-line">{b.payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span><span className="tnum font-medium">{formatTzs(p.amount)}</span><Sub>{fmtDay(p.date)} · {accountName(p.account)}</Sub></span>
                <Button small variant="ghost" aria-label={`Undo payment of ${formatTzs(p.amount)}`} onClick={() => onUndo(p.entryId, `Payment of ${formatTzs(p.amount)} on ${billName(b)}. The bill will be owed again.`)}>Undo</Button>
              </li>
            ))}</ul>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {b.owed > 0 && <Button variant="primary" onClick={onPay}>Pay</Button>}
          {b.payments.length > 0 ? <p className="self-center text-xs text-signal">To undo the bill, undo its payments first.</p>
            : b.opening ? <Button onClick={onDelete}>Delete bill</Button>
            : b.entryId && <Button onClick={() => onUndo(b.entryId!, `${billName(b)} for ${formatTzs(b.amount)}. Goods received with it come off the stock too.`)}>Undo bill</Button>}
        </div>
      </div>
    </Modal>
  );
}
