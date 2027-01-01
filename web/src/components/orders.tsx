"use client";
import { useEffect, useRef, useState } from "react";
import type { Order, OrderStatus } from "@/lib/types";
import { allMethods, methodName } from "@/lib/pay-methods";
import { api, asList, downloadCsv, eatStamp, errMsg, fmtDateTime, receiptNo } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { Amount, LINK_MAIN } from "./office-bits";
import { itemCount, MethodBadges, OrderLine, OrderState, plural, TYPE_LABEL } from "./order-bits";
import { orderTableName, staffName, useStore } from "./store";
import { useApi } from "./use-api";
import { Button, cx, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select, Textarea } from "./ui";

export function OrdersView() {
  const s = useStore();
  const [status, setStatus] = useState<"" | OrderStatus>("");
  const [method, setMethod] = useState("");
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
    const methods = (o: Order) => [...new Set(o.payments.map((p) => methodName(s.business, p.method)))].join(" + ");
    downloadCsv(`orders${from ? `-from-${from}` : ""}${to ? `-to-${to}` : ""}${method ? `-${methodName(s.business, method).toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : ""}.csv`, [
      ["Order", "Receipt", "Created", "Closed", "Status", "Type", "Table", "Staff", "Customer", "Items", "Subtotal (TZS)", "Discount (TZS)", "Discount reason", "Total (TZS)", "VAT (TZS)", "Paid (TZS)", "Change (TZS)", "Payment methods", "Payment details"],
      ...orders.map((o) => [
        o.number, o.receiptNo ? receiptNo(o.receiptNo) : "", eatStamp(o.createdAt), o.closedAt ? eatStamp(o.closedAt) : "", o.status, TYPE_LABEL[o.type],
        orderTableName(s.tables, o) ?? "", staffName(s.staff, o.staffId), o.customerName ?? "", itemCount(o), o.subtotal, o.discount, o.discountReason ?? "", o.total, o.vat, o.paid, Math.max(0, o.paid - o.total), methods(o),
        o.payments.map((p) => `${methodName(s.business, p.method)} ${p.amount}${p.reference ? ` ref ${p.reference}` : ""}`).join("; "),
      ]),
    ]);
  }

  const open = orders?.find((o) => o.id === openId) ?? s.orders.find((o) => o.id === openId) ?? null;

  return (
    <>
      <PageHeader title="Orders" sub="History, newest first (latest 100)" actions={<><Button onClick={exportCsv} disabled={!orders?.length}>Export CSV</Button><Button onClick={reload}>Refresh</Button></>} />
      <section className="card" aria-label="Orders">
        <div className="grid grid-cols-2 gap-3 border-b border-line p-4 *:min-w-0 sm:p-5 lg:grid-cols-4">
          <Field label="Status">{(id) => (
            <Select id={id} value={status} onChange={(e) => setStatus(e.target.value as "" | OrderStatus)}>
              <option value="">All</option><option value="open">Open</option><option value="billing">Billing</option><option value="paid">Paid</option><option value="void">Void</option>
            </Select>
          )}</Field>
          <Field label="Paid by">{(id) => (
            <Select id={id} value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="">Any method</option>
              {allMethods(s.business).map((m) => <option key={m.id} value={m.id}>{methodName(s.business, m.id)}{m.removed && " (removed)"}</option>)}
            </Select>
          )}</Field>
          <Field label="From">{(id) => <Input id={id} type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />}</Field>
          <Field label="To">{(id) => <Input id={id} type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />}</Field>
        </div>

        {error && !orders ? <div className="p-4"><ErrorState message={error} onRetry={reload} /></div> : !orders ? <Loading /> : orders.length === 0 ? (
          <p className="px-4 py-12 text-center text-signal">No orders match these filters.</p>
        ) : (
          <ul className="divide-y divide-line">
            {orders.map((o) => (
              <li key={o.id} className="last:*:rounded-b-2xl">
                <button type="button" onClick={() => setOpenId(o.id)} className="w-full px-4 py-3 text-left transition-colors hover:bg-raised sm:px-5">
                  <OrderLine wide o={o} business={s.business} place={`${orderTableName(s.tables, o) ?? TYPE_LABEL[o.type]} · ${staffName(s.staff, o.staffId)}`}
                    details={[fmtDateTime(o.createdAt), plural(itemCount(o), "item"), ...(o.receiptNo ? [receiptNo(o.receiptNo)] : [])]} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {loading && orders && <p className="mt-3 text-center text-xs text-signal" aria-live="polite">Updating…</p>}
      {open && <OrderDetail order={open} onClose={() => setOpenId(null)} onChanged={reload} />}
    </>
  );
}

function Timeline({ o }: { o: Order }) {
  const { business } = useStore();
  const sent = o.items.map((i) => i.sentAt).filter((x): x is number => !!x);
  const ev: [number, string][] = [[o.createdAt, "Order created"]];
  if (sent.length) ev.push([Math.min(...sent), "Sent to kitchen"]);
  o.payments.forEach((p) => ev.push([p.createdAt, `Payment ${formatTzs(p.amount)} (${methodName(business, p.method)})`]));
  if (o.status === "paid" && o.closedAt) ev.push([o.closedAt, `Paid in full — ${receiptNo(o.receiptNo)}`]);
  if (o.status === "void") ev.push([o.closedAt ?? o.updatedAt, `Voided${o.voidReason ? `: ${o.voidReason}` : ""}`]);
  if (o.status === "billing") ev.push([o.updatedAt, "Bill requested"]);
  ev.sort((a, b) => a[0] - b[0]);
  return (
    <ol className="ml-1 space-y-2.5 border-l border-line pl-5 text-sm">
      {ev.map(([t, label], i) => (
        <li key={i} className="relative">
          <span className="absolute top-1.5 -left-[24.5px] size-2 rounded-full bg-teal" />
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
  // The form opens at the end of a long dialog: bring its buttons into view.
  const form = useRef<HTMLDivElement>(null);
  useEffect(() => { if (voiding) form.current?.scrollIntoView({ block: "nearest" }); }, [voiding]);

  async function doVoid() {
    setBusy(true); setErr(null);
    try {
      await api(`/orders/${o.id}/void`, { method: "POST", body: reason.trim() ? { reason: reason.trim() } : {} });
      onChanged(); onClose();
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  }

  return (
    <Modal title={`Order #${o.number}`} onClose={onClose} wide>
      <div className="space-y-6">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Amount n={o.total} className="text-3xl font-semibold tracking-tight" />
            <span className="flex flex-wrap items-center gap-2.5"><MethodBadges order={o} business={s.business} /><OrderState status={o.status} /></span>
          </div>
          <p className="mt-1 break-words text-signal">{[orderTableName(s.tables, o) ?? TYPE_LABEL[o.type], staffName(s.staff, o.staffId), o.customerName].filter(Boolean).join(" · ")}</p>
          {o.note && <p className="mt-1 break-words text-warn">Note: {o.note}</p>}
        </div>

        <section aria-labelledby="d-items">
          <h3 id="d-items" className="font-medium">Items</h3>
          <ul className="divide-y divide-line border-b border-line">
            {o.items.map((i) => (
              <li key={i.id} className={cx("flex items-start justify-between gap-4 py-2.5", i.voided && "text-signal")}>
                <span className="min-w-0 break-words">
                  <span className={cx(i.voided && "line-through")}><span className="tnum font-medium">{i.qty} ×</span> {i.name}</span>{" "}
                  <span className="ml-1 text-sm text-signal">{i.voided ? "voided" : i.status}</span>
                  {i.note && <span className="block text-sm text-warn">{i.note}</span>}
                </span>
                <span className={cx("tnum whitespace-nowrap", i.voided && "line-through")}>{formatTzs(i.unitPrice * i.qty)}</span>
              </li>
            ))}
          </ul>
          <dl className="tnum mt-3 space-y-1.5 *:flex *:justify-between *:gap-4 [&_dd]:shrink-0">
            {o.discount > 0 && <>
              <div><dt className="text-signal">Subtotal</dt><dd>{formatTzs(o.subtotal)}</dd></div>
              <div className="text-warn"><dt>Discount{o.discountReason ? ` · ${o.discountReason}` : ""}</dt><dd>−{formatTzs(o.discount)}</dd></div>
            </>}
            <div><dt className="text-signal">Net</dt><dd>{formatTzs(o.total - o.vat)}</dd></div>
            <div><dt className="text-signal">VAT{s.business ? ` (${s.business.vatRatePercent}%)` : ""}</dt><dd>{formatTzs(o.vat)}</dd></div>
            <div className="text-lg font-semibold"><dt>Total</dt><dd>{formatTzs(o.total)}</dd></div>
            {o.paid > o.total && <div><dt className="text-signal">Change given</dt><dd>{formatTzs(o.paid - o.total)}</dd></div>}
          </dl>
        </section>

        <section aria-labelledby="d-paid">
          <h3 id="d-paid" className="font-medium">Payments</h3>
          {o.payments.length === 0 ? <p className="mt-1 text-signal">No payments yet.</p> : (
            <ul className="divide-y divide-line">
              {o.payments.map((p) => (
                <li key={p.id} className="flex items-start justify-between gap-4 py-2.5">
                  <span className="min-w-0 break-words">{methodName(s.business, p.method)}{p.reference && <span className="ml-1 text-sm text-signal"> ref {p.reference}</span>}<span className="block text-sm text-signal">{fmtDateTime(p.createdAt)} · {staffName(s.staff, p.staffId)}</span></span>
                  <span className="tnum whitespace-nowrap">{formatTzs(p.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="d-time">
          <h3 id="d-time" className="mb-3 font-medium">Timeline</h3>
          <Timeline o={o} />
        </section>

        {err && <Notice tone="crit">{err}</Notice>}
        {voiding ? (
          <div ref={form} className="space-y-3 rounded-2xl bg-crit/10 p-4">
            <Field label="Reason for voiding (optional)">{(id) => <Textarea id={id} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} />}</Field>
            <div className="flex gap-2"><Button variant="danger" busy={busy} onClick={doVoid}>Void order</Button><Button onClick={() => setVoiding(false)}>Cancel</Button></div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {o.status === "paid" && <a href={`/receipt/${o.id}`} target="_blank" rel="noopener" className={LINK_MAIN}>Receipt</a>}
            {canVoid && <Button variant="ghost" className="text-crit" onClick={() => setVoiding(true)}>Void…</Button>}
            {(o.status === "open" || o.status === "billing") && !canVoid && <p className="text-signal">Orders with payments cannot be voided.</p>}
          </div>
        )}
      </div>
    </Modal>
  );
}
