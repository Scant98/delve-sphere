"use client";
import { useState, type FormEvent } from "react";
import type { Category, Product } from "@/lib/types";
import { api, errMsg, uuid } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { chip } from "./office-bits";
import { useStore } from "./store";
import { Button, Confirm, cx, Empty, Field, Input, Modal, Notice, PageHeader, Select, Toggle } from "./ui";

type Edit = { kind: "product"; value: Partial<Product> } | { kind: "category"; value: Partial<Category> } | null;
type Del = { kind: "product"; item: Product } | { kind: "category"; item: Category } | null;

export function MenuView() {
  const s = useStore();
  const [edit, setEdit] = useState<Edit>(null);
  const [del, setDel] = useState<Del>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const [only, setOnly] = useState("");

  const cats = s.categories, shown = cats.some((c) => c.id === only) ? cats.filter((c) => c.id === only) : cats;
  const inCat = (id: string) => s.products.filter((p) => p.categoryId === id);

  async function toggle(p: Product, patch: Partial<Product>) {
    setRowBusy(p.id); setErr(null);
    try {
      const { id, ...rest } = { ...p, ...patch };
      await api(`/products/${id}`, { method: "PUT", body: rest });
    } catch (e) { setErr(errMsg(e)); }
    setRowBusy(null);
  }
  async function remove() {
    if (!del) return;
    setDelBusy(true); setErr(null);
    try {
      await api(`/${del.kind === "product" ? "products" : "categories"}/${del.item.id}`, { method: "DELETE" });
      setDel(null);
    } catch (e) { setErr(errMsg(e)); }
    setDelBusy(false);
  }

  return (
    <>
      <PageHeader
        title="Menu"
        sub={`${s.products.length} products in ${cats.length} categories`}
        actions={<>
          <Button onClick={() => setEdit({ kind: "category", value: {} })}>Add category</Button>
          <Button variant="primary" disabled={!cats.length} onClick={() => setEdit({ kind: "product", value: { categoryId: cats[0]?.id, available: true, needsPrep: s.business?.vertical === "restaurant" } })}>Add product</Button>
        </>}
      />
      {err && <div className="mb-4"><Notice tone="crit">{err}</Notice></div>}
      {cats.length === 0 ? <Empty>No categories yet. Add a category first, then products.</Empty> : (
        <div className="space-y-4">
          {cats.length > 1 && (
            <div role="group" aria-label="Show a category" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 md:mx-0 md:flex-wrap md:px-0">
              <button type="button" aria-pressed={shown === cats} onClick={() => setOnly("")} className={chip(shown === cats)}>All <span className="tnum ml-1 text-sm font-normal text-signal">{s.products.length}</span></button>
              {cats.map((c) => <button key={c.id} type="button" aria-pressed={only === c.id} onClick={() => setOnly(c.id)} className={chip(only === c.id)}>{c.name} <span className="tnum ml-1 text-sm font-normal text-signal">{inCat(c.id).length}</span></button>)}
            </div>
          )}
          {shown.map((c) => {
            const ps = inCat(c.id).sort((a, b) => a.name.localeCompare(b.name));
            return (
              <section key={c.id} aria-label={c.name} className="card px-4 py-2 sm:px-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="min-w-0 truncate text-lg font-medium">{c.name} <span className="ml-1 text-base font-normal text-signal">{ps.length}</span></h2>
                  <div className="-mr-3 flex shrink-0">
                    <Button small variant="ghost" onClick={() => setEdit({ kind: "category", value: c })}>Rename</Button>
                    <Button small variant="ghost" className="text-signal" onClick={() => setDel({ kind: "category", item: c })}>Delete</Button>
                  </div>
                </div>
                {ps.length === 0 ? <p className="pb-3 text-signal">No products in this category.</p> : (
                  <ul className="divide-y divide-line border-t border-line">
                    {ps.map((p) => (
                      <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
                        <div>
                          <p className={cx("break-words font-medium", !p.available && "text-signal line-through")}>{p.name}</p>
                          <p className="tnum text-signal">{formatTzs(p.price)}</p>
                        </div>
                        <div className="-mr-3 flex lg:order-last">
                          <Button small variant="ghost" onClick={() => setEdit({ kind: "product", value: p })}>Edit</Button>
                          <Button small variant="ghost" className="text-signal" onClick={() => setDel({ kind: "product", item: p })}>Delete</Button>
                        </div>
                        <div className="col-span-2 flex gap-x-6 text-sm text-signal lg:col-span-1">
                          <label className="flex min-h-11 items-center gap-2"><Toggle label={`${p.name} available`} checked={p.available} disabled={rowBusy === p.id} onChange={(v) => toggle(p, { available: v })} /> Available</label>
                          <label className="flex min-h-11 items-center gap-2"><Toggle label={`${p.name} needs kitchen prep`} checked={p.needsPrep} disabled={rowBusy === p.id} onChange={(v) => toggle(p, { needsPrep: v })} /> Kitchen</label>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
      {edit?.kind === "product" && <ProductForm initial={edit.value} cats={cats} onClose={() => setEdit(null)} />}
      {edit?.kind === "category" && <CategoryForm initial={edit.value} nextSort={Math.max(0, ...cats.map((c) => c.sort)) + 1} onClose={() => setEdit(null)} />}
      {del && (
        <Confirm
          title={`Delete ${del.kind}`}
          message={del.kind === "category" ? `Archive category "${del.item.name}"? It must be empty.` : `Archive "${del.item.name}"? Past orders keep their history.`}
          action="Delete" busy={delBusy} error={err} onConfirm={remove} onClose={() => { setDel(null); setErr(null); }}
        />
      )}
    </>
  );
}

function ProductForm({ initial, cats, onClose }: { initial: Partial<Product>; cats: Category[]; onClose: () => void }) {
  const [name, setName] = useState(initial.name ?? "");
  const [categoryId, setCategoryId] = useState(initial.categoryId ?? cats[0]?.id ?? "");
  const [price, setPrice] = useState(initial.price != null ? String(initial.price) : "");
  const [available, setAvailable] = useState(initial.available ?? true);
  const [needsPrep, setNeedsPrep] = useState(initial.needsPrep ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!name.trim()) er.name = "Name is required";
    if (!/^\d+$/.test(price) || Number(price) < 0) er.price = "Whole TZS amount, e.g. 8000";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true); setFormErr(null);
    try {
      await api(`/products/${initial.id ?? uuid()}`, { method: "PUT", body: { categoryId, name: name.trim(), price: Number(price), available, needsPrep } });
      onClose();
    } catch (err) { setFormErr(errMsg(err)); setBusy(false); }
  }

  return (
    <Modal title={initial.id ? "Edit product" : "New product"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        <Field label="Name" error={errors.name}>{(id, d) => <Input id={id} aria-describedby={d} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />}</Field>
        <Field label="Category">{(id) => <Select id={id} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
        <Field label="Price (TZS, VAT inclusive)" error={errors.price}>{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} />}</Field>
        <label className="flex items-center justify-between gap-3"><span>Available for sale</span><Toggle label="Available" checked={available} onChange={setAvailable} /></label>
        <label className="flex items-center justify-between gap-3"><span>Needs kitchen prep<span className="block text-sm text-signal">Off for drinks and packaged goods</span></span><Toggle label="Needs kitchen prep" checked={needsPrep} onChange={setNeedsPrep} /></label>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Save</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}

function CategoryForm({ initial, nextSort, onClose }: { initial: Partial<Category>; nextSort: number; onClose: () => void }) {
  const [name, setName] = useState(initial.name ?? "");
  const [error, setError] = useState<string>();
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Name is required");
    setError(undefined); setBusy(true); setFormErr(null);
    try {
      await api(`/categories/${initial.id ?? uuid()}`, { method: "PUT", body: { name: name.trim(), sort: initial.sort ?? nextSort } });
      onClose();
    } catch (err) { setFormErr(errMsg(err)); setBusy(false); }
  }
  return (
    <Modal title={initial.id ? "Rename category" : "New category"} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        <Field label="Name" error={error}>{(id, d) => <Input id={id} aria-describedby={d} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />}</Field>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Save</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}
