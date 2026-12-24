"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiRequestError, errMsg } from "@/lib/client";
import { tzs, type Order, type Product, type StoreCustomer } from "@/lib/store";
import { ProductPicture } from "./cards";
import { cart, useCart } from "./cart-store";
import { AreaField, SendForm, TextField } from "./forms";
import { Qty } from "./product-view";

interface Priced { items: { product: Product; qty: number }[]; deliveryFee: number | null; vatPercent: number; pickupAddress: string }
/** Server prices for the browser's cart. `turn` forces a reload after a price change. */
function usePriced(turn = 0) {
  const lines = useCart(), key = JSON.stringify(lines);
  const [data, setData] = useState<Priced>(), [error, setError] = useState("");
  useEffect(() => {
    let stale = false;
    api<Priced>("/store/cart", { method: "POST", body: { items: JSON.parse(key) } }).then((d) => { if (!stale) { setData(d); setError(""); } }, (e) => { if (!stale) setError(errMsg(e)); });
    return () => { stale = true; };
  }, [key, turn]);
  return { lines, data, error };
}
const subtotalOf = (d: Priced) => (d.items.every((i) => i.product.price !== null) ? d.items.reduce((t, i) => t + i.product.price! * i.qty, 0) : null);

export function CartView() {
  const { lines, data, error } = usePriced();
  if (!lines.length) return <p className="s-empty">Your cart is empty. <Link className="s-link" href="/hardware">Start shopping</Link></p>;
  if (error && !data) return <p role="alert" className="s-error">{error}</p>;
  if (!data) return <p className="s-empty">Loading your cart…</p>;
  const gone = lines.filter((l) => !data.items.some((i) => i.product.id === l.id)), subtotal = subtotalOf(data);
  const short = data.items.filter((i) => i.product.stockLeft !== null && i.product.stockLeft < i.qty);
  return (
    <div className="s-checkout">
      <ul className="s-cartlist">
        {data.items.map(({ product: p, qty }) => (
          <li key={p.id}>
            <span className="s-cart-photo"><ProductPicture picture={p.pictures[0]} alt="" /></span>
            <div><Link href={`/hardware/p/${p.id}`}><strong>{p.model}</strong></Link><p className="s-sub">{p.brand}</p>
              {p.stockLeft !== null && p.stockLeft < qty && <p className="s-error">{p.stockLeft ? `Only ${p.stockLeft} left` : "Out of stock"}</p>}
              <button type="button" className="s-link" onClick={() => cart.set(p.id, 0)}>Remove<span className="sr-only"> {p.model}</span></button></div>
            <Qty value={lines.find((l) => l.id === p.id)?.qty ?? qty} onChange={(n) => cart.set(p.id, n)} label={p.model} />
            <span className="s-price">{p.price === null ? "Price on request" : tzs(p.price * qty)}</span>
          </li>
        ))}
        {gone.map((l) => <li key={l.id}><div><strong>No longer sold</strong><p className="s-sub">{l.id}</p></div><button type="button" className="s-link" onClick={() => cart.set(l.id, 0)}>Remove</button></li>)}
      </ul>
      <aside className="s-summary">
        <h2>Summary</h2>
        <p><span>Items</span><strong>{subtotal === null ? "To be confirmed" : tzs(subtotal)}</strong></p>
        <p className="s-note">{subtotal === null ? "Some prices are on request. Send the order and we confirm the full amount before you pay." : "Delivery is added at the next step."}</p>
        {gone.length || short.length ? <button type="button" className="s-btn s-btn-wide s-btn-tall" disabled>Fix the items marked above</button> : <Link className="s-btn s-btn-wide s-btn-tall" href="/hardware/checkout">Checkout</Link>}
      </aside>
    </div>
  );
}

export function Checkout({ customer: c, byEmail }: { customer: StoreCustomer; byEmail: boolean }) {
  const router = useRouter();
  const [turn, setTurn] = useState(0), [pickup, setPickup] = useState(false), [sent, setSent] = useState(false);
  const { lines, data, error } = usePriced(turn);
  if (sent) return <p className="s-empty" role="status">Opening your invoice…</p>;
  if (!lines.length) return <p className="s-empty">Your cart is empty. <Link className="s-link" href="/hardware">Start shopping</Link></p>;
  if (!data) return <p className={error ? "s-error" : "s-empty"}>{error || "Loading your order…"}</p>;
  const subtotal = subtotalOf(data), fee = pickup ? 0 : data.deliveryFee, total = subtotal === null || fee === null ? null : subtotal + fee;
  const payNow = total !== null && data.items.every((i) => i.product.stockLeft !== null);
  return (
    <div className="s-checkout">
      <SendForm button={payNow ? "Place order and get invoice" : "Send order for confirmation"} onSend={async (f) => {
        try {
          const { order } = await api<{ order: Order }>("/store/orders", { method: "POST", body: { items: data.items.map((i) => ({ id: i.product.id, qty: i.qty })), fulfilment: pickup ? "pickup" : "delivery", name: f.name, phone: f.phone, email: f.email, city: f.city ?? "", address: f.address ?? "", note: f.note, expectedTotal: total } });
          setSent(true); cart.clear(); router.push(`/hardware/orders/${order.invoice}`);
        } catch (e) { if (e instanceof ApiRequestError && e.status === 409) setTurn((n) => n + 1); throw e; }
      }}>
        <fieldset className="s-fulfil"><legend>How do you want to get it?</legend>
          <label><input type="radio" name="how" checked={!pickup} onChange={() => setPickup(false)} /><span><strong>Delivery</strong><small>{data.deliveryFee === null ? "We confirm the cost for your area" : data.deliveryFee ? tzs(data.deliveryFee) : "Free"}</small></span></label>
          <label><input type="radio" name="how" checked={pickup} onChange={() => setPickup(true)} /><span><strong>Collect it yourself</strong><small>{data.pickupAddress || "We tell you where when it is ready"}</small></span></label>
        </fieldset>
        <TextField label="Name" name="name" defaultValue={c.name} required minLength={2} autoComplete="name" />
        <TextField label="Phone number for this order" name="phone" type="tel" defaultValue={`+${c.phone}`} required autoComplete="tel" hint="Anyone with this number and the invoice number can track the order." />
        {byEmail && <TextField label="Email for order updates (optional)" name="email" type="email" defaultValue={c.email} autoComplete="email" hint="We email your invoice number and every step until it reaches you." />}
        {!pickup && <><TextField label="Town or city" name="city" defaultValue={c.city} required autoComplete="address-level2" /><TextField label="Delivery address" name="address" defaultValue={c.address} required autoComplete="street-address" hint="Street, building and a landmark nearby." /></>}
        <AreaField label="Note for us (optional)" name="note" maxLength={1000} />
      </SendForm>
      <aside className="s-summary">
        <h2>Your order</h2>
        {data.items.map((i) => <p key={i.product.id}><span>{i.qty} × {i.product.model}</span><span>{i.product.price === null ? "On request" : tzs(i.product.price * i.qty)}</span></p>)}
        <hr />
        <p><span>Delivery</span><span>{pickup ? "Collect" : fee === null ? "To be confirmed" : fee ? tzs(fee) : "Free"}</span></p>
        <p className="s-total"><span>Total</span><strong>{total === null ? "To be confirmed" : tzs(total)}</strong></p>
        {data.vatPercent > 0 && total !== null && <p className="s-note">Includes {data.vatPercent}% VAT.</p>}
        <p className="s-note">{payNow ? "You get an invoice number, then choose how to pay." : "You pay nothing now. We confirm price, stock and delivery, then you pay from the invoice page."}</p>
        <Link className="s-link" href="/hardware/cart">Edit cart</Link>
      </aside>
    </div>
  );
}
