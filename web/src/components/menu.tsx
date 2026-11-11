"use client";
import { useState, type FormEvent } from "react";
import type { Category, Product } from "@/lib/types";
import { api, errMsg, uuid } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { useStore } from "./store";
import { Button, Confirm, Empty, Field, Input, Modal, Notice, PageHeader, Select, Toggle } from "./ui";

type Edit = { kind: "product"; value: Partial<Product> } | { kind: "category"; value: Partial<Category> } | null;
type Del = { kind: "product"; item: Product } | { kind: "category"; item: Category } | null;

export function MenuView() {
  const s = useStore();
  const [edit, setEdit] = useState<Edit>(null);
  const [del, setDel] = useState<Del>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  const cats = s.categories;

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
        <div className="space-y-6">
          {cats.map((c) => {
            const ps = s.products.filter((p) => p.categoryId === c.id).sort((a, b) => a.name.localeCompare(b.name));
            return (
              <section key={c.id} aria-label={c.name} className="rounded-2xl border border-line bg-surface">
                <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
                  <h2 className="font-semibold">{c.name} <span className="text-sm font-normal text-signal">({ps.length})</span></h2>
                  <div className="flex gap-1">
                    <Button small variant="ghost" onClick={() => setEdit({ kind: "category", value: c })}>Rename</Button>
                    <Button small variant="ghost" onClick={() => setDel({ kind: "category", item: c })}>Delete</Button>
                  </div>
                </div>
                {ps.length === 0 ? <p className="p-4 text-sm text-signal">No products in this category.</p> : (
                  <ul className="divide-y divide-line">
                    {ps.map((p) => (
                      <li key={p.id} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[1fr_auto_auto_auto]">
                        <div className="min-w-0">
                          <p className={`truncate font-medium ${p.available ? "" : "text-signal line-through"}`}>{p.name}</p>
                          <p className="tnum text-sm text-signal">{formatTzs(p.price)}</p>
                        </div>
                        <div className="flex gap-1 sm:order-last">
                          <Button small variant="ghost" onClick={() => setEdit({ kind: "product", value: p })}>Edit</Button>
                          <Button small variant="ghost" onClick={() => setDel({ kind: "product", item: p })}>Delete</Button>
                        </div>
                        <label className="col-span-1 flex items-center gap-2 text-sm text-signal">
                          <Toggle label={`${p.name} available`} checked={p.available} disabled={rowBusy === p.id} onChange={(v) => toggle(p, { available: v })} /> Available
                        </label>
                        <label className="flex items-center gap-2 text-sm text-signal">
                          <Toggle label={`${p.name} needs kitchen prep`} checked={p.needsPrep} disabled={rowBusy === p.id} onChange={(v) => toggle(p, { needsPrep: v })} /> Kitchen
                        </label>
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
        <label className="flex items-center justify-between gap-3 text-sm"><span>Available for sale</span><Toggle label="Available" checked={available} onChange={setAvailable} /></label>
        <label className="flex items-center justify-between gap-3 text-sm"><span>Needs kitchen prep<span className="block text-xs text-signal">Off for drinks and packaged goods</span></span><Toggle label="Needs kitchen prep" checked={needsPrep} onChange={setNeedsPrep} /></label>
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
