"use client";
import { useEffect, useState } from "react";
import { api, errMsg, fmtDateTime } from "@/lib/client";
import { isPaidStage, orderSteps, PAY_METHODS, statusLabel, tzs, waLink, type Order, type OrderStatus, type OrderSummary, type PayMethod } from "@/lib/store";
import { Head, Tabs } from "../books/bits";
import { LINK_QUIET, Status } from "../office-bits";
import { Badge, Button, Card, Confirm, Empty, Field, Input, Notice, PageHeader, Select, Textarea } from "../ui";
import { useAdmin, Waiting } from "./console";

type Row = OrderSummary & { name: string; phone: string; claimed: boolean };
const VIEWS = { todo: "Needs you", unpaid: "Waiting for payment", moving: "Paid, not delivered", done: "Delivered", cancelled: "Cancelled", all: "All" } as const;
const needsYou = (o: Row) => o.status === "review" || o.claimed || o.status === "paid" || (o.status === "cancelled" && o.paid > 0);
const inView = (o: Row, v: keyof typeof VIEWS) => v === "all" || (v === "todo" ? needsYou(o) : v === "unpaid" ? o.status === "awaiting_payment" : v === "moving" ? isPaidStage(o.status) && o.status !== "delivered" : v === "done" ? o.status === "delivered" : o.status === "cancelled");
const State = ({ o }: { o: Pick<Order, "status" | "fulfilment"> }) => <Status tone={o.status === "cancelled" ? "neutral" : ["review", "awaiting_payment"].includes(o.status) ? "warn" : "teal"}>{statusLabel(o.status, o.fulfilment)}</Status>;

export function Orders() {
  const { data, error, reload } = useAdmin<{ orders: Row[] }>("/admin/store/orders");
  const [view, setView] = useState<keyof typeof VIEWS>("todo"), [q, setQ] = useState(""), [open, setOpen] = useState<string | null>(null);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) reload(); }, 20_000); return () => clearInterval(t); }, [reload]);
  if (open) return <OrderDetail invoice={open} onBack={() => { setOpen(null); reload(); }} />;
  if (!data) return <Waiting error={error} reload={reload} />;
  const needle = q.trim().toLowerCase(), list = data.orders.filter((o) => (needle ? `${o.invoice} ${o.name} ${o.phone}`.toLowerCase().includes(needle) : inView(o, view)));
  return (
    <>
      <PageHeader title="Orders" sub="Confirm new orders, check payments, and move paid orders to the customer." />
      <div className="mb-5 space-y-4">
        <Input type="search" aria-label="Search orders" placeholder="Invoice number, customer or phone" value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-md" />
        <Tabs label="Show" tabs={(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((v) => [v, `${VIEWS[v]} ${data.orders.filter((o) => inView(o, v)).length}`] as const)} value={view} onChange={setView} />
      </div>
      {list.length === 0 ? <Empty>{needle ? "No order matches." : view === "todo" ? "Nothing is waiting for you." : "No orders here."}</Empty> : (
        <ul className="card divide-y divide-line overflow-hidden">{list.map((o) => (
          <li key={o.invoice}><button type="button" onClick={() => setOpen(o.invoice)} className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-raised sm:px-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.5fr)_minmax(0,1.9fr)_8.5rem]">
            <span><strong className="block font-semibold whitespace-nowrap">{o.invoice}</strong><span className="text-sm text-signal">{fmtDateTime(o.createdAt)}</span></span><span className="min-w-0 max-lg:col-span-2"><span className="block truncate">{o.name}</span><span className="text-sm text-signal">+{o.phone}</span></span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 max-lg:col-span-2"><State o={o} />{o.claimed && <Badge tone="warn">Check payment</Badge>}{o.status === "cancelled" && o.paid > 0 && <Badge tone="crit">Money to return</Badge>}</span><span className="tnum text-right font-semibold whitespace-nowrap max-lg:col-start-2 max-lg:row-start-1">{o.total === null ? "Needs a price" : tzs(o.total)}</span>
          </button></li>))}</ul>
      )}
    </>
  );
}

function OrderDetail({ invoice, onBack }: { invoice: string; onBack: () => void }) {
  const path = `/admin/store/orders/${invoice}`, { data, setData, error, reload } = useAdmin<{ order: Order }>(path);
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(""), [cancelling, setCancelling] = useState(false);
  if (!data) return <Waiting error={error} reload={reload} />;
  const o = data.order;
  const send = async (url: string, method: string, body: object) => { setBusy(true); setFailed(""); try { setData(await api<{ order: Order }>(url, { method, body })); return true; } catch (e) { setFailed(errMsg(e)); return false; } finally { setBusy(false); } };
  const due = o.total === null ? null : o.total - o.paid, pricing = ["review", "awaiting_payment"].includes(o.status) && !o.paid, claimed = o.payments.filter((p) => p.status === "claimed");
  return (
    <>
      <Button small variant="ghost" className="-ml-3 mb-1" onClick={onBack}>← Back to orders</Button>
      <PageHeader title={o.invoice} sub={`${o.name}, +${o.phone}`} actions={<><span className="mr-2"><State o={o} /></span><a className={LINK_QUIET} href={waLink(o.phone, `Hello ${o.name}, about your DELVE invoice ${o.invoice}: `)} target="_blank" rel="noopener">WhatsApp customer</a></>} />
      {failed && <div className="mb-4"><Notice tone="crit">{failed}</Notice></div>}
      {o.status === "cancelled" && o.paid > 0 && <div className="mb-4"><Notice tone="crit">This order is cancelled but {tzs(o.paid)} was received. Return it to the customer.</Notice></div>}
      {isPaidStage(o.status) && due !== null && due > 0 && <div className="mb-4"><Notice tone="crit">A payment was reversed after this order moved on. {tzs(due)} is still owed.</Notice></div>}
      <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-5">
          {pricing ? <Prices key={`${o.status}${o.total}`} o={o} busy={busy} onSave={(b) => send(path, "PATCH", b)} /> : (
            <Card><Head title="Items" /><ul className="tnum space-y-2 text-sm">{o.items.map((i, n) => <li key={n} className="flex justify-between gap-3"><span>{i.qty} × {i.brand} {i.model}</span><span>{i.unitPrice === null ? "No price" : tzs(i.unitPrice * i.qty)}</span></li>)}<li className="flex justify-between border-t border-line pt-2"><span>Delivery</span><span>{tzs(o.deliveryFee ?? 0)}</span></li><li className="flex justify-between font-semibold"><span>Total</span><span>{o.total === null ? "No price" : tzs(o.total)}</span></li></ul></Card>
          )}
          <Card><Head title={o.fulfilment === "pickup" ? "Customer collects" : "Deliver to"} />{o.fulfilment === "delivery" && <p>{o.address}, {o.city}</p>}{o.note && <p className="mt-2 whitespace-pre-line text-sm text-signal">“{o.note}”</p>}</Card>
          <Card><Head title="History" sub="The customer sees this too." /><ul className="divide-y divide-line text-sm *:py-2.5">{[...o.events].reverse().map((e, i) => <li key={i}><span className="tnum block text-xs text-signal">{fmtDateTime(e.at)}</span> {e.status && <strong className="font-medium">{statusLabel(e.status, o.fulfilment)}</strong>} {e.note}</li>)}</ul></Card>
        </div>
        <div className="space-y-5">
          <Card><Head title="Payments" />
            <ul className="space-y-2 text-sm">{o.payments.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2"><span><span className="tnum">{tzs(p.amount)}</span> {PAY_METHODS[p.method]}<span className="block text-signal">{p.reference} {fmtDateTime(p.at)}</span></span><Badge tone={p.status === "confirmed" ? "teal" : ["claimed", "pending"].includes(p.status) ? "warn" : "crit"}>{{ claimed: "Check it", pending: "Not finished", confirmed: "Received", rejected: "Not found", failed: "Failed", reversed: "Reversed" }[p.status]}</Badge></li>)}{o.payments.length === 0 && <li className="text-signal">Nothing yet.</li>}</ul>
            {claimed.map((p) => <Decide key={p.id} amount={Math.min(p.amount, due ?? p.amount)} reference={p.reference} busy={busy} onDecide={(b) => send(`/admin/store/payments/${p.id}`, "PATCH", b)} />)}
            {o.status === "awaiting_payment" && due !== null && !claimed.length && <Record key={due} due={due} busy={busy} onSave={(b) => send(`${path}/payments`, "POST", b)} />}
          </Card>
          {isPaidStage(o.status) && <Move key={o.status} o={o} busy={busy} onSave={(b) => send(path, "PATCH", b)} />}
          {!["cancelled", "delivered"].includes(o.status) && <Button variant="ghost" className="text-crit" onClick={() => setCancelling(true)}>Cancel this order</Button>}
        </div>
      </div>
      {cancelling && <Confirm title="Cancel order" message={o.paid ? `The customer already paid ${tzs(o.paid)}. You need to return it yourself.` : "The customer sees the order as cancelled. Reserved stock goes back on sale."} action="Cancel order" busy={busy} onClose={() => setCancelling(false)} onConfirm={async () => { await send(path, "PATCH", { status: "cancelled" }); setCancelling(false); }} />}
    </>
  );
}
type Save = (b: object) => Promise<boolean>;
const digits = (s: string) => Number(s.replace(/\D/g, ""));
function Prices({ o, busy, onSave }: { o: Order; busy: boolean; onSave: Save }) {
  const [prices, setPrices] = useState(o.items.map((i) => String(i.unitPrice ?? ""))), [fee, setFee] = useState(String(o.deliveryFee ?? "")), [note, setNote] = useState("");
  const ready = prices.every((p) => digits(p) > 0) && (o.fulfilment === "pickup" || fee.trim() !== ""), total = o.items.reduce((t, i, n) => t + i.qty * digits(prices[n]), digits(fee));
  const review = o.status === "review";
  return (
    <Card><Head title={review ? "Confirm this order" : "Prices"} sub={review ? "Check the stock, fill in the prices and delivery, then confirm. The customer can pay after that." : "You can change these until a payment arrives."} />
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave({ prices: prices.map(digits), ...(o.fulfilment === "delivery" ? { deliveryFee: digits(fee) } : {}), ...(review ? { confirm: true } : {}), note }); }}>
        {o.items.map((i, n) => <label key={n} className="grid grid-cols-[1fr_10rem] items-center gap-3 text-sm"><span>{i.qty} × {i.brand} <strong>{i.model}</strong></span><Input aria-label={`Price for one ${i.model}`} inputMode="numeric" placeholder="Price for one" value={prices[n]} onChange={(e) => setPrices(prices.map((p, k) => (k === n ? e.target.value : p)))} /></label>)}
        {o.fulfilment === "delivery" && <label className="grid grid-cols-[1fr_10rem] items-center gap-3 text-sm"><span>Delivery to {o.city}</span><Input inputMode="numeric" placeholder="0 if free" value={fee} onChange={(e) => setFee(e.target.value)} /></label>}
        <Field label="Message to the customer (optional)">{(id) => <Input id={id} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <div className="flex flex-wrap items-center justify-between gap-3"><strong className="tnum text-lg font-semibold">Total {tzs(total)}</strong><Button type="submit" variant="primary" busy={busy} disabled={!ready}>{review ? "Confirm and send invoice" : "Save prices"}</Button></div>
      </form></Card>
  );
}
function Decide({ amount: first, reference, busy, onDecide }: { amount: number; reference: string; busy: boolean; onDecide: Save }) {
  const [amount, setAmount] = useState(String(first));
  return <div className="mt-4 space-y-3 border-t border-line pt-4"><p className="text-sm">Look for reference <strong>{reference}</strong> in your bank or phone messages. Did the money arrive?</p><Field label="Amount received (TZS)">{(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field><div className="flex gap-2"><Button variant="primary" busy={busy} disabled={!digits(amount)} onClick={() => onDecide({ accept: true, amount: digits(amount) })}>Yes, received</Button><Button busy={busy} onClick={() => onDecide({ accept: false })}>Not found</Button></div></div>;
}
function Record({ due, busy, onSave }: { due: number; busy: boolean; onSave: Save }) {
  const [amount, setAmount] = useState(String(due)), [method, setMethod] = useState<PayMethod>("mobile"), [reference, setReference] = useState("");
  return <form className="mt-4 space-y-3 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); onSave({ method, amount: digits(amount), reference }); }}><p className="text-sm font-medium">Record a payment you received</p><div className="grid grid-cols-2 gap-3"><Field label="Paid by">{(id) => <Select id={id} value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>{Object.entries(PAY_METHODS).filter(([k]) => k !== "online").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field><Field label="Amount (TZS)">{(id) => <Input id={id} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />}</Field></div><Field label="Reference">{(id) => <Input id={id} maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} />}</Field><Button type="submit" variant="primary" busy={busy} disabled={!digits(amount)}>Record payment</Button></form>;
}
function Move({ o, busy, onSave }: { o: Order; busy: boolean; onSave: Save }) {
  const steps = orderSteps(o.fulfilment).filter((s) => isPaidStage(s) && s !== "paid"), next = steps[steps.indexOf(o.status) + 1] ?? o.status;
  const [status, setStatus] = useState<OrderStatus>(next), [note, setNote] = useState(""), [courier, setCourier] = useState(o.courier), [ref, setRef] = useState(o.courierRef), [eta, setEta] = useState(o.eta);
  return (
    <Card><Head title="Update tracking" /><form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await onSave({ ...(status !== o.status ? { status } : {}), note, courier, courierRef: ref, eta })) setNote(""); }}>
      <Field label="Where is it now?">{(id) => <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as OrderStatus)}>{!steps.includes(o.status) && <option value={o.status}>{statusLabel(o.status, o.fulfilment)}</option>}{steps.map((s) => <option key={s} value={s}>{statusLabel(s, o.fulfilment)}</option>)}</Select>}</Field>
      <Field label="Update for the customer" hint="For example: left Dar es Salaam on the 14:00 bus.">{(id, d) => <Textarea id={id} aria-describedby={d} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      {o.fulfilment === "delivery" && <div className="grid grid-cols-2 gap-3"><Field label="Carried by">{(id) => <Input id={id} maxLength={80} value={courier} onChange={(e) => setCourier(e.target.value)} />}</Field><Field label="Waybill or plate">{(id) => <Input id={id} maxLength={80} value={ref} onChange={(e) => setRef(e.target.value)} />}</Field></div>}
      <Field label={o.fulfilment === "pickup" ? "Ready on" : "Expected arrival"}>{(id) => <Input id={id} maxLength={60} placeholder="Friday 2 January" value={eta} onChange={(e) => setEta(e.target.value)} />}</Field>
      <Button type="submit" variant="primary" busy={busy}>Save update</Button></form></Card>
  );
}
