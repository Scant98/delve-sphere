"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { summaryOf, type Product } from "@/lib/store";
import { Price, ProductPicture } from "./cards";
import { cart } from "./cart-store";
import { Icon } from "./icons";

export function AddToCart({ product: p, qty = 1, open, whatsappHref }: { product: Product; qty?: number; open: boolean; whatsappHref: string }) {
  const [added, setAdded] = useState(false);
  if (!open) return <a className="s-btn s-btn-wide" href={whatsappHref} target="_blank" rel="noopener">Ask on WhatsApp</a>;
  if (p.availability === "out") return <button type="button" className="s-btn s-btn-wide" disabled>Out of stock</button>;
  return (
    <button type="button" className="s-btn s-btn-wide" onClick={() => { cart.add(p.id, qty); setAdded(true); setTimeout(() => setAdded(false), 1600); }}>
      <span aria-live="polite">{added ? "Added to cart" : "Add to Cart"}</span>
    </button>
  );
}

export function Specs({ product: p }: { product: Product }) {
  const poe = p.power && p.power !== "No PoE output" ? `PoE ${p.power}` : null;
  return (
    <ul className="s-specs">
      {p.ports && <li><Icon name="ports" size={18} />{p.ports} ports</li>}
      {poe && <li><Icon name="bolt" size={18} />{poe}</li>}
      {p.availability === "in" && <li><Icon name="check" size={18} />In stock</li>}
    </ul>
  );
}

const PAGE = 24;
const SORTS = { suggested: "Suggested", low: "Price: low to high", high: "Price: high to low", name: "Name" } as const;

export function ProductGrid({ products, open, whatsapp, filters = true }: { products: Product[]; open: boolean; whatsapp: string; filters?: boolean }) {
  const router = useRouter();
  const [brand, setBrand] = useState(""), [sort, setSort] = useState<keyof typeof SORTS>("suggested"), [limit, setLimit] = useState(PAGE);
  const [panel, setPanel] = useState(false), [ports, setPorts] = useState(""), [poe, setPoe] = useState(false), [stock, setStock] = useState(false);
  const [compare, setCompare] = useState<Product[]>([]);
  const brands = useMemo(() => {
    const n = new Map<string, number>();
    for (const p of products) n.set(p.brand, (n.get(p.brand) ?? 0) + 1);
    return [...n].sort((a, b) => Number(!a[0]) - Number(!b[0]) || b[1] - a[1]);
  }, [products]);
  const hasPorts = products.some((p) => p.ports);
  const active = Number(!!ports) + Number(poe) + Number(stock);
  const list = products.filter((p) => (brand === "" || p.brand === brand.slice(1))
    && (!ports || (p.ports !== null && (ports === "s" ? p.ports < 12 : ports === "m" ? p.ports >= 12 && p.ports < 40 : p.ports >= 40)))
    && (!poe || (p.power !== "No PoE output" && (p.power !== null || /\bpoe\b/i.test(p.description)))) && (!stock || p.availability === "in"));
  if (sort === "name") list.sort((a, b) => a.model.localeCompare(b.model));
  else if (sort !== "suggested") list.sort((a, b) => (a.price === null ? 1 : b.price === null ? -1 : sort === "low" ? a.price - b.price : b.price - a.price));
  const pick = (f: () => void) => { f(); setLimit(PAGE); };
  return (
    <>
      {filters && (
        <div className="s-filterbar">
          <button type="button" className="s-chip" aria-expanded={panel} onClick={() => setPanel(!panel)}><Icon name="filter" size={18} />Filter{active > 0 && ` (${active})`}</button>
          <div className="s-pills" role="group" aria-label="Brand">
            <button type="button" aria-pressed={brand === ""} onClick={() => pick(() => setBrand(""))}>All ({products.length})</button>
            {/* "=" keeps "no brand" apart from "all" */}
            {brands.length > 1 && brands.map(([b, n]) => <button key={b} type="button" aria-pressed={brand === `=${b}`} onClick={() => pick(() => setBrand(`=${b}`))}>{b || "Other"} ({n})</button>)}
          </div>
          <label className="s-sort"><span className="sr-only">Sort by</span><select value={sort} onChange={(e) => setSort(e.target.value as keyof typeof SORTS)}>{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
      )}
      <div className={panel ? "s-listing s-listing-open" : "s-listing"}>
        {panel && (
          <aside className="s-panel" aria-label="Filters">
            {hasPorts && <fieldset><legend>Port count</legend><div className="s-choices">{([["s", "Under 12"], ["m", "12 to 39"], ["l", "40 or more"]] as const).map(([v, l]) => <button key={v} type="button" aria-pressed={ports === v} onClick={() => pick(() => setPorts(ports === v ? "" : v))}>{l}</button>)}</div></fieldset>}
            <label className="s-check"><span>PoE</span><input type="checkbox" checked={poe} onChange={(e) => pick(() => setPoe(e.target.checked))} /></label>
            <label className="s-check"><span>In stock now</span><input type="checkbox" checked={stock} onChange={(e) => pick(() => setStock(e.target.checked))} /></label>
            {active > 0 && <button type="button" className="s-link" onClick={() => pick(() => { setPorts(""); setPoe(false); setStock(false); })}>Clear filters</button>}
          </aside>
        )}
        <div>
          <p className="sr-only" aria-live="polite">{list.length} products</p>
          {list.length === 0 && <p className="s-empty">No product matches these filters.</p>}
          <div className="s-grid">
            {list.slice(0, limit).map((p) => {
              const on = compare.some((c) => c.id === p.id);
              return (
                <article key={p.id} className="s-product">
                  <Link href={`/hardware/p/${p.id}`} className="s-product-photo" tabIndex={-1} aria-hidden="true"><ProductPicture picture={p.pictures[0]} alt="" /></Link>
                  <label className="s-compare"><input type="checkbox" checked={on} disabled={!on && compare.length >= 3} onChange={() => setCompare(on ? compare.filter((c) => c.id !== p.id) : [...compare, p])} />Compare<span className="sr-only"> {p.model}</span></label>
                  <div className="s-product-copy">
                    <h3><Link href={`/hardware/p/${p.id}`}>{p.model}</Link></h3>
                    <p className="s-sub">{p.brand || " "}</p>
                    <p className="s-desc">{summaryOf(p.description)}</p>
                    <Specs product={p} />
                    <Price product={p} />
                    <AddToCart product={p} open={open} whatsappHref={`https://wa.me/${whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello, what is the price of ${p.brand} ${p.model}?`)}`} />
                  </div>
                </article>
              );
            })}
          </div>
          {list.length > limit && <p className="s-more-row"><button type="button" className="s-btn s-btn-quiet" onClick={() => setLimit(limit + PAGE)}>Show more ({list.length - limit})</button></p>}
        </div>
      </div>
      {compare.length > 0 && (
        <aside className="s-comparebar" aria-label="Compare">
          <p>{compare.map((c) => c.model).join(", ")}</p>
          <button type="button" className="s-btn" disabled={compare.length < 2} onClick={() => router.push(`/hardware/compare?ids=${compare.map((c) => c.id).join(",")}`)}>Compare ({compare.length}/3)</button>
          <button type="button" className="s-link" onClick={() => setCompare([])}>Clear</button>
        </aside>
      )}
    </>
  );
}
