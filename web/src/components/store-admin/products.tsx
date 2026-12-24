"use client";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import { api, errMsg } from "@/lib/client";
import { CATEGORIES, tzs, type AdminProduct, type CategorySlug } from "@/lib/store";
import { Badge, Button, Card, Confirm, Empty, Field, Input, Modal, Notice, PageHeader, Select, Textarea, Toggle } from "../ui";
import { useAdmin, Waiting } from "./console";
import { DropArea, sendPicture } from "./pictures";

const plain = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]/g, "");
const VIEWS = { all: "All products", nopicture: "Without a picture", noprice: "Without a price", hidden: "Hidden", out: "Out of stock" } as const;

export function Products() {
  const { data, setData, error, reload } = useAdmin<{ products: AdminProduct[] }>("/admin/store/products");
  const [q, setQ] = useState(""), [category, setCategory] = useState(""), [view, setView] = useState<keyof typeof VIEWS>("all"), [limit, setLimit] = useState(40);
  const [open, setOpen] = useState<string | "new" | null>(null), [pricing, setPricing] = useState(false), [many, setMany] = useState(false);
  const [busy, setBusy] = useState<string>(), [failed, setFailed] = useState("");
  if (!data) return <Waiting error={error} reload={reload} />;
  const put = (p: AdminProduct) => setData((d) => d && { products: d.products.some((x) => x.id === p.id) ? d.products.map((x) => (x.id === p.id ? p : x)) : [p, ...d.products] });
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = data.products.filter((p) => (!category || p.category === category) && words.every((w) => `${p.brand} ${p.model} ${p.description}`.toLowerCase().includes(w))
    && (view === "all" || (view === "nopicture" && !p.pictures.length) || (view === "noprice" && p.price === null) || (view === "hidden" && !p.active) || (view === "out" && p.stock === 0)));
  const current = data.products.find((p) => p.id === open);
  async function quickPicture(p: AdminProduct, files: File[]) {
    setBusy(p.id); setFailed("");
    try { for (const [i, f] of files.entries()) put((await sendPicture<{ product: AdminProduct }>(`/admin/store/products/${p.id}/pictures${i === 0 ? "?main=1" : ""}`, f)).product); }
    catch (e) { setFailed(`${p.model}: ${errMsg(e)}`); } finally { setBusy(undefined); }
  }
  return (
    <>
      <PageHeader title="Products and pictures" sub={`${data.products.length} products, ${data.products.filter((p) => !p.pictures.length).length} without a picture, ${data.products.filter((p) => p.price === null).length} without a price`}
        actions={<><Button onClick={() => setPricing(true)}>Set many prices</Button><Button onClick={() => setMany(true)}>Upload many pictures</Button><Button variant="primary" onClick={() => setOpen("new")}>Add product</Button></>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <Input type="search" aria-label="Search products" placeholder="Search by model, brand or description" value={q} onChange={(e) => { setQ(e.target.value); setLimit(40); }} />
        <Select aria-label="Department" value={category} onChange={(e) => { setCategory(e.target.value); setLimit(40); }}><option value="">Every department</option>{CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</Select>
        <Select aria-label="Show" value={view} onChange={(e) => { setView(e.target.value as keyof typeof VIEWS); setLimit(40); }}>{Object.entries(VIEWS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
      </div>
      {failed && <div className="mb-4"><Notice tone="crit">{failed}</Notice></div>}
      {list.length === 0 && <Empty>No products here.</Empty>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {list.slice(0, limit).map((p) => (
          <li key={p.id} className="flex gap-3 rounded-2xl border border-line bg-surface p-3">
            <div className="w-24 shrink-0"><DropArea label={`Add a picture to ${p.model}`} busy={busy === p.id} onFiles={(f) => quickPicture(p, f)} className="h-24 overflow-hidden bg-white p-1 text-xs text-[#50565e]">
              {p.pictures[0] ? <Image src={p.pictures[0].url} alt="" width={p.pictures[0].width} height={p.pictures[0].height} unoptimized className="max-h-[86px] w-auto object-contain" /> : "Add picture"}
            </DropArea></div>
            <button type="button" onClick={() => setOpen(p.id)} className="min-w-0 flex-1 text-left">
              <span className="block truncate font-semibold hover:text-teal-hi">{p.model}</span><span className="block truncate text-sm text-signal">{p.brand || "No brand"}</span>
              <span className="tnum mt-1 block text-sm">{p.price === null ? "No price" : tzs(p.price)}</span>
              <span className="mt-1.5 flex flex-wrap gap-1">{!p.active && <Badge tone="warn">Hidden</Badge>}{p.featured && <Badge tone="teal">Recommended</Badge>}{p.stock !== null && <Badge tone={p.stock ? "neutral" : "crit"}>{p.stock ? `${p.stock} in stock` : "Out of stock"}</Badge>}</span>
            </button>
          </li>
        ))}
      </ul>
      {list.length > limit && <div className="mt-5 text-center"><Button onClick={() => setLimit(limit + 60)}>Show more ({list.length - limit})</Button></div>}
      {(open === "new" || current) && <Editor key={open} product={current} onSaved={(p) => { put(p); if (open === "new") setOpen(p.id); }} onDeleted={() => { setData({ products: data.products.filter((p) => p.id !== open) }); setOpen(null); }} onClose={() => setOpen(null)} />}
      {pricing && <Pricing onClose={() => setPricing(false)} onDone={reload} />}
      {many && <ManyPictures products={data.products} onSaved={put} onClose={() => setMany(false)} />}
    </>
  );
}

const numberOrNull = (v: string) => { const n = v.replace(/[,\s]/g, ""); return n === "" ? null : Number(n); };
function Editor({ product: p, onSaved, onDeleted, onClose }: { product?: AdminProduct; onSaved: (p: AdminProduct) => void; onDeleted: () => void; onClose: () => void }) {
  const [f, setF] = useState({ model: p?.model ?? "", brand: p?.brand ?? "", category: p?.category ?? "switching" as CategorySlug, description: p?.description ?? "", price: String(p?.price ?? ""), stock: String(p?.stock ?? ""), cost: String(p?.cost ?? ""), ports: String(p?.ports ?? ""), power: p?.power ?? "", featured: p?.featured ?? false, active: p?.active ?? true });
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ tone: "crit" | "teal"; text: string }>(), [removing, setRemoving] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  async function run(job: () => Promise<string | void>) { setBusy(true); setMsg(undefined); try { const text = await job(); if (text) setMsg({ tone: "teal", text }); } catch (e) { setMsg({ tone: "crit", text: errMsg(e) }); } finally { setBusy(false); } }
  const save = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const body = { ...f, price: numberOrNull(f.price), stock: numberOrNull(f.stock), cost: numberOrNull(f.cost), ports: numberOrNull(f.ports), power: f.power.trim() || null };
    const { product } = await api<{ product: AdminProduct }>(p ? `/admin/store/products/${p.id}` : "/admin/store/products", { method: p ? "PATCH" : "POST", body });
    onSaved(product); return p ? "Saved. The shop shows it now." : "Added. Now add its pictures.";
  }); };
  const picture = (path: string, method: string) => run(async () => { onSaved((await api<{ product: AdminProduct }>(path, { method })).product); });
  return (
    <Modal title={p ? p.model : "Add product"} onClose={onClose} wide sticky>
      <div className="space-y-5">
        {p ? (
          <section>
            <p className="mb-2 text-sm font-medium">Pictures <span className="font-normal text-signal">The first one shows in lists.</span></p>
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {p.pictures.map((x, i) => (
                <figure key={x.id} className="rounded-xl border border-line p-1.5">
                  <div className="grid h-24 place-items-center rounded-lg bg-white"><Image src={x.url} alt={`Picture ${i + 1}`} width={x.width} height={x.height} unoptimized className="max-h-24 w-auto object-contain" /></div>
                  <figcaption className="mt-1 flex justify-between text-xs">{i === 0 ? <span className="py-1 text-teal-hi">First</span> : <button type="button" disabled={busy} className="py-1 hover:text-teal-hi" onClick={() => picture(`/admin/store/pictures/${x.id}`, "PATCH")}>Put first</button>}<button type="button" disabled={busy} className="py-1 text-crit" onClick={() => picture(`/admin/store/pictures/${x.id}`, "DELETE")}>Remove</button></figcaption>
                </figure>
              ))}
              <DropArea label="Add pictures" busy={busy} className="h-full min-h-32 p-2" onFiles={(files) => run(async () => { for (const file of files) onSaved((await sendPicture<{ product: AdminProduct }>(`/admin/store/products/${p.id}/pictures`, file)).product); return "Picture added."; })}>Click or drop pictures here</DropArea>
            </div>
          </section>
        ) : <p className="text-sm text-signal">Save the product first, then add its pictures.</p>}
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Model or name">{(id) => <Input id={id} required maxLength={120} value={f.model} onChange={set("model")} />}</Field>
            <Field label="Brand">{(id) => <Input id={id} maxLength={60} value={f.brand} onChange={set("brand")} />}</Field>
            <Field label="Selling price (TZS)" hint="Empty shows “Price on request”.">{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" value={f.price} onChange={set("price")} />}</Field>
            <Field label="Quantity in stock" hint="Empty: you confirm stock on each order.">{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" value={f.stock} onChange={set("stock")} />}</Field>
            <Field label="Department">{(id) => <Select id={id} value={f.category} onChange={set("category")}>{CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</Select>}</Field>
            <Field label="Supplier cost (TZS, before VAT)" hint={p?.supplierNote ? `Supplier list, 11 Dec 2026: ${p.supplierNote}` : "Only staff see this."}>{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" value={f.cost} onChange={set("cost")} />}</Field>
          </div>
          <Field label="Description" hint="The first line shows on the card. Lines like “PORT: 8 x Gigabit” become a table.">{(id, d) => <Textarea id={id} aria-describedby={d} rows={5} maxLength={4000} value={f.description} onChange={set("description")} />}</Field>
          {f.category === "switching" && <div className="grid gap-4 sm:grid-cols-2"><Field label="Number of ports">{(id) => <Input id={id} inputMode="numeric" value={f.ports} onChange={set("ports")} />}</Field><Field label="PoE budget">{(id) => <Input id={id} value={f.power} onChange={set("power")} placeholder="384 W" />}</Field></div>}
          <div className="flex flex-wrap gap-6 text-sm"><span className="flex items-center gap-2"><Toggle label="Show in the shop" checked={f.active} onChange={(v) => setF({ ...f, active: v })} />Show in the shop</span><span className="flex items-center gap-2"><Toggle label="Recommend on the home page" checked={f.featured} onChange={(v) => setF({ ...f, featured: v })} />Recommend on the home page</span></div>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <div className="flex flex-wrap gap-2"><Button type="submit" variant="primary" busy={busy}>Save</Button><Button onClick={onClose}>Close</Button>{p && <Button variant="ghost" className="ml-auto text-crit" onClick={() => setRemoving(true)}>Delete product</Button>}</div>
        </form>
      </div>
      {removing && p && <Confirm title="Delete product" message={`${p.model} and its pictures are deleted for good. To take it off the shop for a while, switch off “Show in the shop” instead.`} action="Delete" busy={busy} error={msg?.tone === "crit" ? msg.text : null} onClose={() => setRemoving(false)} onConfirm={() => run(async () => { await api(`/admin/store/products/${p.id}`, { method: "DELETE" }); onDeleted(); })} />}
    </Modal>
  );
}

function Pricing({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [category, setCategory] = useState(""), [markup, setMarkup] = useState(""), [vat, setVat] = useState(true), [overwrite, setOverwrite] = useState(false);
  const [plan, setPlan] = useState<{ count: number; examples: { id: string; model: string; cost: number; price: number }[] }>(), [busy, setBusy] = useState(false), [error, setError] = useState(""), [saved, setSaved] = useState(false);
  const change = (f: () => void) => { f(); setPlan(undefined); setSaved(false); };
  async function go(preview: boolean) {
    setBusy(true); setError("");
    try { setPlan(await api("/admin/store/pricing", { method: "POST", body: { category: category || null, markupPercent: Number(markup), addVat: vat, overwrite, preview } })); if (!preview) { setSaved(true); onDone(); } }
    catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <Modal title="Set many prices" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); go(true); }}>
        <p className="text-sm text-signal">Works out selling prices from the supplier cost of each product, rounded up to the next 500 (100 for small items).</p>
        <Field label="Your markup on the cost (%)">{(id) => <Input id={id} type="number" min={0} max={500} step="0.5" required value={markup} onChange={(e) => change(() => setMarkup(e.target.value))} />}</Field>
        <Field label="Department">{(id) => <Select id={id} value={category} onChange={(e) => change(() => setCategory(e.target.value))}><option value="">Every department</option>{CATEGORIES.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</Select>}</Field>
        <div className="space-y-3 text-sm"><span className="flex items-center gap-2"><Toggle label="Add 18% VAT" checked={vat} onChange={(v) => change(() => setVat(v))} />Add 18% VAT to the price</span><span className="flex items-center gap-2"><Toggle label="Replace existing prices" checked={overwrite} onChange={(v) => change(() => setOverwrite(v))} />Replace prices that are already set</span></div>
        {error && <Notice tone="crit">{error}</Notice>}
        {plan && <Notice tone="teal">{saved ? `${plan.count} prices saved.` : `${plan.count} products will get a price.`}</Notice>}
        {plan && !saved && plan.examples.length > 0 && <ul className="tnum space-y-1 text-sm">{plan.examples.map((x) => <li key={x.id} className="flex justify-between gap-3"><span className="truncate">{x.model}</span><span className="shrink-0 text-signal">{tzs(x.cost)} to <strong className="text-mist">{tzs(x.price)}</strong></span></li>)}</ul>}
        <div className="flex gap-2">{plan && !saved && plan.count > 0 ? <Button variant="primary" busy={busy} onClick={() => go(false)}>Save {plan.count} prices</Button> : !saved && <Button type="submit" variant="primary" busy={busy}>Show me first</Button>}<Button onClick={onClose}>{saved ? "Done" : "Cancel"}</Button></div>
      </form>
    </Modal>
  );
}

function ManyPictures({ products, onSaved, onClose }: { products: AdminProduct[]; onSaved: (p: AdminProduct) => void; onClose: () => void }) {
  const [log, setLog] = useState<{ file: string; text: string; ok: boolean }[]>([]), [busy, setBusy] = useState(false);
  async function go(files: File[]) {
    setBusy(true); setLog([]);
    const by = new Map<string, AdminProduct | null>();
    for (const p of products) for (const k of new Set([plain(p.model), plain(p.id), plain(p.brand + p.model)])) by.set(k, by.has(k) ? null : p);   // null: two products share the name
    for (const f of files) {
      const p = by.get(plain(f.name)) ?? by.get(plain(f.name.replace(/[ _-]*\(?\d\)?(\.\w+)$/, "$1")));
      let line = { file: f.name, text: "No product with this name", ok: false };
      if (p) try { onSaved((await sendPicture<{ product: AdminProduct }>(`/admin/store/products/${p.id}/pictures?main=1`, f)).product); line = { file: f.name, text: `Added to ${p.model}`, ok: true }; } catch (e) { line.text = errMsg(e); }
      setLog((l) => [...l, line]);
    }
    setBusy(false);
  }
  return (
    <Modal title="Upload many pictures" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-signal">Name each file after the model, for example <strong className="text-mist">SG3428MP.jpg</strong>. Capitals, spaces and dashes do not matter.</p>
        <DropArea label="Choose pictures" busy={busy} className="min-h-36 p-4" onFiles={go}>Click or drop all the pictures here</DropArea>
        {log.length > 0 && <Card className="max-h-64 overflow-y-auto"><ul className="space-y-1 text-sm" aria-live="polite">{log.map((l, i) => <li key={i} className={l.ok ? "text-teal-hi" : "text-crit"}>{l.file}: {l.text}</li>)}</ul></Card>}
      </div>
    </Modal>
  );
}
