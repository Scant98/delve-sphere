"use client";
import { useState } from "react";
import type { Picture, Product } from "@/lib/store";
import { ProductPicture } from "./cards";
import { AddToCart } from "./product-grid";
import { Price } from "./cards";

export function Gallery({ pictures, name }: { pictures: Picture[]; name: string }) {
  const [on, setOn] = useState(0);
  return (
    <div className="s-gallery">
      {pictures.length > 1 && <div className="s-thumbs">{pictures.map((p, i) => <button key={p.id} type="button" aria-label={`Picture ${i + 1}`} aria-pressed={i === on} onClick={() => setOn(i)}><ProductPicture picture={p} alt="" /></button>)}</div>}
      <div className="s-stage"><ProductPicture picture={pictures[on]} alt={name} lazy={false} /></div>
    </div>
  );
}
export function Qty({ value, onChange, max, label }: { value: number; onChange: (n: number) => void; max?: number | null; label: string }) {
  const top = max ?? 9999;
  return (
    <span className="s-qty">
      <button type="button" aria-label={`Fewer ${label}`} disabled={value <= 1} onClick={() => onChange(value - 1)}>&minus;</button>
      <input aria-label={`Quantity of ${label}`} inputMode="numeric" value={value} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, "")); onChange(Math.min(top, Math.max(1, n || 1))); }} />
      <button type="button" aria-label={`More ${label}`} disabled={value >= top} onClick={() => onChange(value + 1)}>+</button>
    </span>
  );
}
export function BuyBox({ product, open, whatsappHref }: { product: Product; open: boolean; whatsappHref: string }) {
  const [qty, setQty] = useState(1);
  return (
    <div className="s-buy">
      <div><Price product={product} />{open && product.availability !== "out" && <Qty value={qty} onChange={setQty} max={product.stockLeft} label={product.model} />}</div>
      <AddToCart product={product} qty={qty} open={open} whatsappHref={whatsappHref} />
    </div>
  );
}
