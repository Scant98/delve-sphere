"use client";
import { useEffect, useRef, useState } from "react";
import { PAYMENT_METHODS, type Order, type OrderStatus, type PaymentMethod } from "@/lib/types";
import { api, asList, downloadCsv, eatStamp, errMsg, fmtDateTime, receiptNo } from "@/lib/client";
import { formatTzs, METHOD_LABEL } from "@/lib/money";
import { DishThumb } from "./dish";
import { itemCount, MethodBadges, plural, StatusBadge, TYPE_LABEL } from "./order-bits";
import { orderTableName, staffName, useStore } from "./store";
import { useApi } from "./use-api";
import { Button, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select, Textarea } from "./ui";

export function OrdersView() {
  const s = useStore();
  const [status, setStatus] = useState<"" | OrderStatus>("");
  const [method, setMethod] = useState<"" | PaymentMethod>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const q = new URLSearchParams({ limit: "100" });
  if (status) q.set("status", status);
  if (method) q.set("method", method);
  if (from) q.set("from", from);
  if (to) q.set("to", to);
  const { data, error, loading, reload } = useApi<unknown>(`/orders?${q}`);
  const orders = data ? asList<Order>(data, "orders") : undefined;

  // Live: refetch (debounced) whenever the change stream advances.
  const seen = useRef(s.seq);
  useEffect(() => {
    if (seen.current === s.seq) return;
    seen.current = s.seq;
    const id = setTimeout(reload, 800);
    return () => clearTimeout(id);
  }, [s.seq, reload]);

  function exportCsv() {
    if (!orders?.length) return;
    const methods = (o: Order) => [...new Set(o.payments.map((p) => METHOD_LABEL[p.method] ?? p.method))].join(" + ");
    downloadCsv(`orders${from ? `-from-${from}` : ""}${to ? `-to-${to}` : ""}${method ? `-${method}` : ""}.csv`, [
      ["Order", "Receipt", "Created", "Closed", "Status", "Type", "Table", "Staff", "Customer", "Items", "Subtotal (TZS)", "Discount (TZS)", "Discount reason", "Total (TZS)", "VAT (TZS)", "Paid (TZS)", "Change (TZS)", "Payment methods", "Payment details"],
      ...orders.map((o) => [
        o.number, o.receiptNo ? receiptNo(o.receiptNo) : "", eatStamp(o.createdAt), o.closedAt ? eatStamp(o.closedAt) : "", o.status, TYPE_LABEL[o.type],
        orderTableName(s.tables, o) ?? "", staffName(s.staff, o.staffId), o.customerName ?? "", itemCount(o), o.subtotal, o.discount, o.discountReason ?? "", o.total, o.vat, o.paid, Math.max(0, o.paid - o.total), methods(o),
        o.payments.map((p) => `${METHOD_LABEL[p.method] ?? p.method} ${p.amount}${p.reference ? ` ref ${p.reference}` : ""}`).join("; "),
      ]),
    ]);
  }

  const open = orders?.find((o) => o.id === openId) ?? s.orders.find((o) => o.id === openId) ?? null;

  return (
    <>
      <PageHeader title="Orders" sub="History, newest first (latest 100)" actions={<><Button onClick={exportCsv} disabled={!orders?.length}>Export CSV</Button><Button onClick={reload}>Refresh</Button></>} />
      <div className="mb-4 grid grid-cols-2 gap-3 *:min-w-0 lg:grid-cols-4">
        <Field label="Status">{(id) => (
          <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as "" | OrderStatus)}>
            <option value="">All</option><option value="open">Open</option><option value="billing">Billing</option><option value="paid">Paid</option><option value="void">Void</option>
          </Select>
        )}</Field>
        <Field label="Paid by">{(id) => (
          <Select id={id} value={method} onChange={(e) => setMethod(e.target.value as "" | PaymentMethod)}>
            <option value="">Any method</option>
            {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
          </Select>
        )}</Field>
        <Field label="From">{(id) => <Input id={id} type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />}</Field>
        <Field label="To">{(id) => <Input id={id} type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />}</Field>
      </div>

      {error && !orders ? <ErrorState message={error} onRetry={reload} /> : !orders ? <Loading /> : orders.length === 0 ? (
        <Empty>No orders match these filters.</Empty>
      ) : (
        <ul className="space-y-2">
          {orders.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => setOpenId(o.id)} className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 rounded-2xl border border-line bg-surface px-4 py-3 text-left hover:border-teal">
                <span className="tnum font-semibold">#{o.number}</span>
                <span className="truncate text-sm text-signal">{orderTableName(s.tables, o) ?? TYPE_LABEL[o.type]} · {staffName(s.staff, o.staffId)}</span>
                <span className="tnum text-right font-semibold">{formatTzs(o.total)}</span>
                <span className="col-span-2 text-xs text-signal">{fmtDateTime(o.createdAt)} · {plural(itemCount(o), "item")}{o.receiptNo ? ` · ${receiptNo(o.receiptNo)}` : ""}</span>
                <span className="flex flex-wrap items-center justify-end gap-1"><MethodBadges order={o} /><StatusBadge status={o.status} /></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {loading && orders && <p className="mt-3 text-center text-xs text-signal" aria-live="polite">Updating…</p>}
      {open && <OrderDetail order={open} onClose={() => setOpenId(null)} onChanged={reload} />}
    </>
  );
}

function Timeline({ o }: { o: Order }) {
  const sent = o.items.map((i) => i.sentAt).filter((x): x is number => !!x);
  const ev: [number, string][] = [[o.createdAt, "Order created"]];
  if (sent.length) ev.push([Math.min(...sent), "Sent to kitchen"]);
  o.payments.forEach((p) => ev.push([p.createdAt, `Payment ${formatTzs(p.amount)} (${METHOD_LABEL[p.method] ?? p.method})`]));
  if (o.status === "paid" && o.closedAt) ev.push([o.closedAt, `Paid in full — ${receiptNo(o.receiptNo)}`]);
  if (o.status === "void") ev.push([o.closedAt ?? o.updatedAt, `Voided${o.voidReason ? `: ${o.voidReason}` : ""}`]);
  if (o.status === "billing") ev.push([o.updatedAt, "Bill requested"]);
  ev.sort((a, b) => a[0] - b[0]);
  return (
    <ol className="space-y-1.5 border-l border-line pl-4 text-sm">
      {ev.map(([t, label], i) => (
        <li key={i} className="relative">
          <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-teal" />
          <span className="tnum text-signal">{fmtDateTime(t)}</span> · {label}
        </li>
      ))}
    </ol>
  );
}

function OrderDetail({ order: o, onClose, onChanged }: { order: Order; onClose: () => void; onChanged: () => void }) {
  const s = useStore();
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canVoid = (o.status === "open" || o.status === "billing") && o.payments.length === 0;

  async function doVoid() {
    setBusy(true); setErr(null);
    try {
      await api(`/orders/${o.id}/void`, { method: "POST", body: reason.trim() ? { reason: reason.trim() } : {} });
      onChanged(); onClose();
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  }

  return (
    <Modal title={`Order #${o.number}`} onClose={onClose} wide>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm text-signal">
          <StatusBadge status={o.status} /><MethodBadges order={o} />
          <span>{orderTableName(s.tables, o) ?? TYPE_LABEL[o.type]}</span>·<span>{staffName(s.staff, o.staffId)}</span>
          {o.customerName && <><span>·</span><span>{o.customerName}</span></>}
        </div>
        {o.note && <p className="text-sm text-warn">Note: {o.note}</p>}

        <div>
          <h3 className="mb-2 text-sm font-semibold">Items</h3>
          <ul className="divide-y divide-line rounded-xl border border-line">
            {o.items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <DishThumb name={i.name} among={o.items} className={i.voided ? "size-10 opacity-40 grayscale" : "size-10"} />
                <span className={`min-w-0 flex-1 ${i.voided ? "text-signal line-through" : ""}`}>
                  <span className="tnum">{i.qty}×</span> {i.name}
                  {i.note && <span className="block text-xs text-warn">{i.note}</span>}
                  <span className="ml-2 text-xs text-signal">{i.voided ? "voided" : i.status}</span>
                </span>
                <span className={`tnum ${i.voided ? "text-signal line-through" : ""}`}>{formatTzs(i.unitPrice * i.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="tnum mt-3 space-y-1 text-sm">
            {o.discount > 0 && <>
              <div className="flex justify-between"><dt className="text-signal">Subtotal</dt><dd>{formatTzs(o.subtotal)}</dd></div>
              <div className="flex justify-between gap-3"><dt className="text-warn">Discount{o.discountReason ? ` · ${o.discountReason}` : ""}</dt><dd className="shrink-0 text-warn">−{formatTzs(o.discount)}</dd></div>
            </>}
            <div className="flex justify-between"><dt className="text-signal">Net</dt><dd>{formatTzs(o.total - o.vat)}</dd></div>
            <div className="flex justify-between"><dt className="text-signal">VAT{s.business ? ` (${s.business.vatRatePercent}%)` : ""}</dt><dd>{formatTzs(o.vat)}</dd></div>
            <div className="flex justify-between text-base font-semibold"><dt>Total</dt><dd>{formatTzs(o.total)}</dd></div>
            {o.paid > o.total && <div className="flex justify-between"><dt className="text-signal">Change given</dt><dd>{formatTzs(o.paid - o.total)}</dd></div>}
          </dl>
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold">Payments</h3>
          {o.payments.length === 0 ? <p className="text-sm text-signal">No payments yet.</p> : (
            <ul className="divide-y divide-line rounded-xl border border-line text-sm">
              {o.payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span><span className="font-medium">{METHOD_LABEL[p.method] ?? p.method}</span>{p.reference && <span className="ml-2 text-xs text-signal">ref {p.reference}</span>}<span className="block text-xs text-signal">{fmtDateTime(p.createdAt)} · {staffName(s.staff, p.staffId)}</span></span>
                  <span className="tnum">{formatTzs(p.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <h3 className="mb-2 text-sm font-semibold">Timeline</h3>
          <Timeline o={o} />
        </div>

        {err && <Notice tone="crit">{err}</Notice>}
        {voiding ? (
          <div className="space-y-3 rounded-xl border border-crit/40 p-3">
            <Field label="Reason for voiding (optional)">{(id) => <Textarea id={id} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />}</Field>
            <div className="flex gap-2"><Button variant="danger" busy={busy} onClick={doVoid}>Void order</Button><Button onClick={() => setVoiding(false)}>Cancel</Button></div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {o.status === "paid" && <a href={`/receipt/${o.id}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center rounded-xl bg-teal px-4 text-sm font-semibold text-on-accent hover:bg-teal-hi">Receipt</a>}
            {canVoid && <Button variant="danger" onClick={() => setVoiding(true)}>Void…</Button>}
            {(o.status === "open" || o.status === "billing") && !canVoid && <p className="text-sm text-signal">Orders with payments cannot be voided.</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
