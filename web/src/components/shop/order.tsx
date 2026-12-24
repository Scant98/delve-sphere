"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, errMsg, fmtDateTime } from "@/lib/client";
import { orderSteps, PAY_METHODS, statusLabel, tzs, waLink, type Fulfilment, type Order, type OrderEvent, type OrderStatus, type StoreSettings, type Tracking } from "@/lib/store";
import { SendForm, TextField } from "./forms";
import { Icon } from "./icons";

export function Timeline({ status, fulfilment, events }: { status: OrderStatus; fulfilment: Fulfilment; events: OrderEvent[] }) {
  const cancelled = status === "cancelled", steps = orderSteps(fulfilment), now = steps.indexOf(status);
  const last = (s: OrderStatus) => events.findLast((e) => e.status === s);
  const shown = steps.filter((s) => s !== "review" || last("review"));   // most in-stock orders are never reviewed
  return (
    <div>
      {cancelled ? <p className="s-error">This order was cancelled.</p> : (
        <ol className="s-steps">
          {shown.map((s) => {
            const at = steps.indexOf(s), done = at < now || status === "delivered", e = at <= now ? last(s) : undefined;
            return <li key={s} data-state={done ? "done" : at === now ? "now" : "next"} aria-current={at === now ? "step" : undefined}><span className="s-dot">{done && <Icon name="check" size={16} />}</span><strong>{statusLabel(s, fulfilment)}</strong>{e && <time>{fmtDateTime(e.at)}</time>}</li>;
          })}
        </ol>
      )}
      <h3 className="s-small-title">Updates</h3>
      <ul className="s-updates">{[...events].reverse().map((e, i) => <li key={i}><time>{fmtDateTime(e.at)}</time><span><strong>{e.status ? statusLabel(e.status, fulfilment) : "Note"}</strong>{e.note && <> {e.note}</>}</span></li>)}</ul>
    </div>
  );
}
export function Courier({ o }: { o: Pick<Order, "courier" | "courierRef" | "eta"> }) {
  if (!o.courier && !o.eta && !o.courierRef) return null;
  return <dl className="s-courier">{o.eta && <div><dt>Expected</dt><dd>{o.eta}</dd></div>}{o.courier && <div><dt>Carried by</dt><dd>{o.courier}</dd></div>}{o.courierRef && <div><dt>Waybill or plate</dt><dd>{o.courierRef}</dd></div>}</dl>;
}

export function TrackForm({ invoice }: { invoice: string }) {
  const [t, setT] = useState<Tracking>();
  return (
    <div className="s-track">
      <SendForm button="Track" onSend={async (f) => { setT(undefined); setT((await api<{ tracking: Tracking }>("/store/track", { method: "POST", body: f })).tracking); }}>
        <TextField label="Invoice number" name="invoice" defaultValue={invoice} required placeholder="DLV-2026-00001" autoCapitalize="characters" />
        <TextField label="Phone number on the order" name="phone" type="tel" required autoComplete="tel" placeholder="0746 822 307" />
      </SendForm>
      {t && <section className="s-box s-open" aria-live="polite"><h2>{t.invoice}: {statusLabel(t.status, t.fulfilment)}</h2><p className="s-sub">{t.items.map((i) => `${i.qty} × ${i.brand} ${i.model}`).join(", ")}{t.city && `. Going to ${t.city}`}</p><Courier o={t} /><Timeline {...t} /></section>}
    </div>
  );
}

export function OrderView({ order: first, settings: s, online, check }: { order: Order; settings: StoreSettings; online: "off" | "test" | "live"; check: boolean }) {
  const router = useRouter();
  const [o, setO] = useState(first), [busy, setBusy] = useState(false), [error, setError] = useState(""), [sure, setSure] = useState(false);
  const path = `/store/orders/${o.invoice}`, pending = o.payments.some((p) => p.status === "pending"), claimed = o.payments.find((p) => p.status === "claimed");
  const live = !["delivered", "cancelled"].includes(o.status);
  // Keeps the page current while someone watches it. Right after paying online it looks more often.
  useEffect(() => {
    if (!live) return;
    const load = () => { if (!document.hidden) api<{ order: Order }>(path).then((r) => setO(r.order), () => {}); };
    if (check) load();
    const t = setInterval(load, check && pending ? 5_000 : 30_000);
    return () => clearInterval(t);
  }, [path, live, check, pending]);
  const act = async (f: () => Promise<void>) => { setBusy(true); setError(""); try { await f(); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); } };
  const due = o.total === null ? null : o.total - o.paid, rejected = o.payments.at(-1)?.status === "rejected", failed = o.payments.at(-1)?.status === "failed";
  return (
    <>
      <div className="s-invoice-head"><div><h1 className="s-title">Invoice <span>{o.invoice}</span></h1><p className="s-sub">{fmtDateTime(o.createdAt)}</p></div><button type="button" className="s-btn s-btn-quiet s-noprint" onClick={() => window.print()}>Print invoice</button></div>
      <div className="s-checkout">
        <div>
          <section className="s-box s-open s-noprint"><h2>{statusLabel(o.status, o.fulfilment)}</h2><Courier o={o} /><Timeline status={o.status} fulfilment={o.fulfilment} events={o.events} /></section>
          <section className="s-box s-open">
            <div className="s-parties"><div><h3 className="s-small-title">From</h3><p><strong>{s.sellerName}</strong><br />{s.sellerAddress}{s.tin && <><br />TIN {s.tin}</>}</p></div><div><h3 className="s-small-title">To</h3><p><strong>{o.name}</strong><br />+{o.phone}{o.fulfilment === "delivery" ? <><br />{o.address}, {o.city}</> : <><br />Collecting{s.pickupAddress && ` from ${s.pickupAddress}`}</>}</p></div></div>
            <div className="s-scroll"><table className="s-table">
              <thead><tr><th scope="col">Item</th><th scope="col">Qty</th><th scope="col">Price</th><th scope="col">Amount</th></tr></thead>
              <tbody>{o.items.map((i, n) => <tr key={n}><td><strong>{i.model}</strong><br /><span className="s-sub">{i.brand}</span></td><td>{i.qty}</td><td>{i.unitPrice === null ? "To confirm" : tzs(i.unitPrice)}</td><td>{i.unitPrice === null ? "To confirm" : tzs(i.unitPrice * i.qty)}</td></tr>)}</tbody>
              <tfoot>
                <tr><th scope="row" colSpan={3}>Delivery</th><td>{o.fulfilment === "pickup" ? "Collect" : o.deliveryFee === null ? "To confirm" : o.deliveryFee ? tzs(o.deliveryFee) : "Free"}</td></tr>
                <tr className="s-total"><th scope="row" colSpan={3}>Total</th><td>{o.total === null ? "To confirm" : tzs(o.total)}</td></tr>
                {o.vatPercent > 0 && o.total !== null && <tr><th scope="row" colSpan={3}>VAT included ({o.vatPercent}%)</th><td>{tzs(Math.round(o.total * o.vatPercent / (100 + o.vatPercent)))}</td></tr>}
                {o.paid > 0 && <><tr><th scope="row" colSpan={3}>Paid</th><td>{tzs(o.paid)}</td></tr><tr><th scope="row" colSpan={3}>Balance</th><td>{tzs(Math.max(0, due ?? 0))}</td></tr></>}
              </tfoot>
            </table></div>
          </section>
        </div>
        <aside className="s-summary s-noprint">
          {o.status === "review" && <><h2>We are checking your order</h2><p className="s-note">We confirm the price, stock and delivery. This page then shows the amount and how to pay.</p></>}
          {o.status === "awaiting_payment" && due !== null && (
            <>
              <h2>Pay {tzs(due)}</h2>
              {check && pending && <p className="s-note" role="status">Waiting for the payment to be confirmed. This page updates by itself.</p>}
              {failed && <p className="s-error">The last online payment did not go through. You can try again.</p>}
              {online !== "off" && <><button type="button" className="s-btn s-btn-wide s-btn-tall" disabled={busy} onClick={() => act(async () => { const { url } = await api<{ url: string }>(`${path}/payments`, { method: "PUT" }); window.location.assign(url); })}>{busy ? "Opening…" : "Pay online"}</button><p className="s-note">Mobile money or card, on Pesapal&rsquo;s secure page.{online === "test" && " Test mode: no real money moves."}</p><hr /></>}
              <h3 className="s-small-title">{online === "off" ? "How to pay" : "Or pay directly"}</h3>
              {s.payInstructions ? <p className="s-pre">{s.payInstructions}</p> : <p className="s-note"><a className="s-link" href={waLink(s.whatsapp, `Hello, how can I pay invoice ${o.invoice}?`)} target="_blank" rel="noopener">Ask us on WhatsApp</a> for the bank or mobile money details.</p>}
              <p className="s-note">Write <strong>{o.invoice}</strong> as the payment reference.</p>
              {claimed ? <p className="s-ok" role="status">We received your {PAY_METHODS[claimed.method].toLowerCase()} reference {claimed.reference} and are checking it.</p> : (
                <details className="s-box"><summary>I have paid</summary>
                  {rejected && <p className="s-error">We could not find your last payment. Check the reference and send it again.</p>}
                  <SendForm button="Send" onSend={async (f) => setO((await api<{ order: Order }>(`${path}/payments`, { method: "POST", body: f })).order)}>
                    <div className="s-field"><label htmlFor="pay-method">Paid by</label><select id="pay-method" name="method" defaultValue="mobile"><option value="mobile">Mobile money</option><option value="bank">Bank transfer</option><option value="cash">Cash</option></select></div>
                    <TextField label="Reference on the receipt or SMS" name="reference" required minLength={3} maxLength={80} />
                  </SendForm>
                </details>
              )}
            </>
          )}
          {o.paid > 0 && o.status !== "awaiting_payment" && <><h2>{tzs(o.paid)} paid</h2>{o.payments.filter((p) => p.status === "confirmed").map((p) => <p key={p.id} className="s-note">{PAY_METHODS[p.method]} {p.reference}, {fmtDateTime(p.at)}</p>)}</>}
          {error && <p role="alert" className="s-error">{error}</p>}
          <a className="s-link" href={waLink(s.whatsapp, `Hello, I have a question about invoice ${o.invoice}.`)} target="_blank" rel="noopener">Ask about this order</a>
          {["review", "awaiting_payment"].includes(o.status) && !o.paid && !claimed && (sure
            ? <p className="s-note">Cancel this order? <button type="button" className="s-link s-danger" disabled={busy} onClick={() => act(async () => { setO((await api<{ order: Order }>(path, { method: "DELETE" })).order); setSure(false); router.refresh(); })}>Yes, cancel it</button> <button type="button" className="s-link" onClick={() => setSure(false)}>Keep it</button></p>
            : <button type="button" className="s-link s-danger" onClick={() => setSure(true)}>Cancel order</button>)}
        </aside>
      </div>
    </>
  );
}
