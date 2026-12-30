"use client";
import "./white.css";
import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Category, Product } from "@/lib/types";
import { api, ApiRequestError, errMsg, uuid } from "@/lib/client";
import { dishPhoto, ownPhoto } from "@/lib/dish-photos";
import { formatTzs } from "@/lib/money";
import { isManager } from "@/lib/pos/ops";
import { shrinkPhoto } from "@/lib/shrink-photo";
import { Icon, setLang, useLang, useT } from "./pos/kit";
import { useStore } from "./store";
import { Button, Confirm, cx, Empty, Field, Input, Modal, Notice, PageHeader, Select, Toggle } from "./ui";

type Edit = { kind: "product"; value: Partial<Product> } | { kind: "category"; value: Partial<Category> } | null;
type Del = { kind: "product"; item: Product } | { kind: "category"; item: Category } | null;
type Show = "any" | "on" | "off";
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** Sends an already shrunk photograph. Fails with the name of the text to show. */
async function sendPhoto(id: string, photo: Blob) {
  const res = await fetch(`/api/v1/products/${id}/picture`, { method: "PUT", body: photo, headers: { "content-type": photo.type }, credentials: "same-origin" }).catch(() => null);
  if (!res?.ok) throw new Error(res?.status === 422 ? "mn_photo_small" : "mn_photo_failed");
}

export function MenuView() {
  const s = useStore(), t = useT(), lang = useLang(), boss = !!s.me && isManager(s.me.role), kitchen = !!s.business?.modules.includes("kitchen");
  const [cat, setCat] = useState<string | null>(null), [q, setQ] = useState(""), [show, setShow] = useState<Show>("any"), [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState<Edit>(null), [del, setDel] = useState<Del>(null), [delBusy, setDelBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null), [rowBusy, setRowBusy] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  useEffect(() => { if (!note) return; const id = setTimeout(() => setNote(null), 3500); return () => clearTimeout(id); }, [note]);

  const cats = s.categories, chosenCat = cats.some((c) => c.id === cat) ? cat : null, find = plain(q.trim());
  const fits = (p: Product) => (!find || plain(p.name).includes(find)) && (show === "any" || p.available === (show === "on"));
  const inCat = (id: string) => s.products.filter((p) => p.categoryId === id);
  const groups = cats.filter((c) => !chosenCat || c.id === chosenCat).map((c) => ({ c, all: inCat(c.id).length, list: inCat(c.id).filter(fits).sort((a, b) => a.name.localeCompare(b.name)) }));
  const looking = !!find || show !== "any", found = groups.reduce((n, g) => n + g.list.length, 0), off = s.products.filter((p) => !p.available).length;
  const chosen = s.products.find((p) => p.id === sel);

  async function change(p: Product, patch: Partial<Product>) {
    setRowBusy(p.id); setErr(null);
    try {
      const { id, ...rest } = { ...p, ...patch };
      await api(`/products/${id}`, { method: "PUT", body: rest });
      if (patch.available !== undefined) setNote(t(patch.available ? "mn_is_on" : "mn_is_off", p.name));
    } catch (e) { setErr(errMsg(e)); }
    setRowBusy(null);
  }
  /** Null takes the photograph away. */
  async function photo(p: Product, file: File | null) {
    setRowBusy(p.id); setErr(null);
    try {
      if (!file) await api(`/products/${p.id}/picture`, { method: "DELETE" });
      else { const small = await shrinkPhoto(file); if (!small) throw new Error("mn_photo_bad"); await sendPhoto(p.id, small); }
      setNote(t(file ? "mn_photo_saved" : "mn_photo_removed"));
    } catch (e) { setErr(e instanceof ApiRequestError ? e.message : t((e as Error).message)); }
    setRowBusy(null);
  }
  async function remove() {
    if (!del) return;
    setDelBusy(true); setErr(null);
    try { await api(`/${del.kind === "product" ? "products" : "categories"}/${del.item.id}`, { method: "DELETE" }); setDel(null); }
    catch (e) { setErr(errMsg(e)); }
    setDelBusy(false);
  }
  const add = () => setEdit({ kind: "product", value: { categoryId: chosenCat ?? cats[0]?.id, available: true, needsPrep: s.business?.vertical === "restaurant" } });
  const inside = del?.kind === "category" ? inCat(del.item.id).length : 0;

  const pill = (id: string | null, name: string, n: number) => (
    <button key={id ?? "all"} type="button" aria-pressed={chosenCat === id} onClick={(e) => { setCat(id); e.currentTarget.scrollIntoView({ block: "nearest", inline: "center" }); }}
      className={cx("inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-[15px] whitespace-nowrap transition-colors", chosenCat === id ? "fp-metal font-semibold" : "font-medium text-mist hover:bg-black/5")}>
      {name}<span className={cx("tnum text-sm font-normal", chosenCat === id ? "text-white/80" : "text-signal")}>{n}</span>
    </button>
  );
  return (
    <div lang={lang}>
      <PageHeader
        title={t("mn_title")} sub={`${t("mn_sub", s.products.length)}, ${t("mn_groups", cats.length)}`}
        actions={<>
          <div role="group" aria-label={t("language")} className="flex w-full sm:w-auto">{(["en", "sw"] as const).map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)} className={cx("min-h-11 min-w-11 rounded-lg px-2 text-sm font-medium", l === lang ? "text-teal-hi underline underline-offset-4" : "text-signal hover:text-mist")}>{l === "en" ? "English" : "Kiswahili"}</button>)}</div>
          {boss && <><Button onClick={() => setEdit({ kind: "category", value: {} })}>{t("mn_add_cat")}</Button><Button variant="primary" className="fp-metal" disabled={!cats.length} onClick={add}>{t("mn_add")}</Button></>}
        </>}
      />
      {err && !del && <div className="mb-4"><Notice tone="crit">{err}</Notice></div>}
      {cats.length === 0 ? <Empty>{t(boss ? "mn_none" : "mn_none_view")}</Empty> : (
        <div className="white rounded-2xl border border-line pb-6">
          <div style={{ boxShadow: "inset 0 1px 0 #fff, 0 1px 0 var(--color-line), 0 10px 18px -16px rgb(0 24 26 / 0.45)" }} className="fp-glass sticky top-[53px] z-10 rounded-t-2xl md:top-0">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 p-2">
              <div role="group" aria-label={t("mn_cats")} className="no-scrollbar order-2 flex w-full min-w-0 gap-1 overflow-x-auto lg:order-1 lg:w-auto lg:flex-1">{pill(null, t("mn_all"), s.products.length)}{cats.map((c) => pill(c.id, c.name, inCat(c.id).length))}</div>
              <div className="order-1 flex w-full gap-2 lg:order-2 lg:w-auto">
                <div className="relative min-w-0 flex-1 lg:w-60">
                  <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-signal"><Icon d="search" className="size-5" /></span>
                  <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("mn_search")} aria-label={t("mn_search")} className="bg-surface pl-10" />
                </div>
                <div className="w-32 shrink-0 sm:w-36"><Select aria-label={t("mn_show")} value={show} onChange={(e) => setShow(e.target.value as Show)} className="bg-surface"><option value="any">{t("mn_any")}</option><option value="on">{t("mn_on")}</option><option value="off">{t("mn_off")}{off ? ` (${off})` : ""}</option></Select></div>
              </div>
            </div>
          </div>
          {looking && found === 0 ? (
            <div role="status" className="grid min-h-60 content-center justify-items-center gap-4 p-6 text-center text-signal"><p>{t("mn_no_match")}</p><Button onClick={() => { setQ(""); setShow("any"); setCat(null); }}>{t("mn_reset")}</Button></div>
          ) : groups.filter((g) => !looking || g.list.length).map(({ c, all, list }) => (
            <section key={c.id} aria-label={c.name} className="px-3 pt-6 sm:px-5">
              <div className="mb-3 flex min-h-11 items-center justify-between gap-3 border-b-2 border-[#0b4043]">
                <h2 className="min-w-0 truncate text-xl font-semibold tracking-tight">{c.name} <span className="tnum text-sm font-normal text-signal">{looking ? `${list.length}/${all}` : all}</span></h2>
                {boss && <div className="flex shrink-0"><Button variant="ghost" className="min-w-11 px-3" onClick={() => setEdit({ kind: "category", value: c })} aria-label={`${t("mn_rename")}: ${c.name}`}>{t("mn_rename")}</Button><Button variant="ghost" className="min-w-11 px-3" onClick={() => { setErr(null); setDel({ kind: "category", item: c }); }} aria-label={`${t("mn_delete")}: ${c.name}`}>{t("mn_delete")}</Button></div>}
              </div>
              {list.length === 0 ? <p className="py-4 text-sm text-signal">{t("mn_cat_empty")}</p> : (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17.5rem),1fr))] gap-3">
                  {list.map((p) => <Dish key={p.id} p={p} on={p.id === sel} kitchen={kitchen} busy={rowBusy === p.id} onOpen={() => setSel(p.id)} onSwitch={boss ? (v) => change(p, { available: v }) : undefined} />)}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
      {note && <p role="status" className="white fixed inset-x-4 bottom-6 z-40 mx-auto w-fit rounded-xl border border-line px-4 py-3 text-sm font-medium shadow-xl">{note}</p>}
      {chosen && <Details key={chosen.id} p={chosen} cat={cats.find((c) => c.id === chosen.categoryId)?.name} kitchen={kitchen} boss={boss} busy={rowBusy === chosen.id} error={err} onClose={() => { setSel(null); setErr(null); }}
        onChange={(patch) => change(chosen, patch)} onPhoto={(f) => photo(chosen, f)} onEdit={() => { setSel(null); setEdit({ kind: "product", value: chosen }); }} onDelete={() => { setSel(null); setErr(null); setDel({ kind: "product", item: chosen }); }} />}
      {edit?.kind === "product" && <ProductForm initial={edit.value} cats={cats} onClose={() => setEdit(null)} />}
      {edit?.kind === "category" && <CategoryForm initial={edit.value} nextSort={Math.max(0, ...cats.map((c) => c.sort)) + 1} onClose={() => setEdit(null)} />}
      {del && (
        <Confirm title={t(del.kind === "category" ? "mn_del_cat" : "mn_del_product")} action={t("mn_delete")} busy={delBusy} error={err} onConfirm={remove} onClose={() => { setDel(null); setErr(null); }}
          message={del.kind === "product" ? t("mn_del_product_text", del.item.name) : t(inside ? "mn_del_cat_text" : "mn_del_cat_empty", del.item.name, inside)} />
      )}
    </div>
  );
}

/** One height for every card, and the price always in the same corner, so a column of prices can be read straight down. */
function Dish({ p, on, kitchen, busy, onOpen, onSwitch }: { p: Product; on: boolean; kitchen: boolean; busy: boolean; onOpen: () => void; onSwitch?: (v: boolean) => void }) {
  const t = useT(), mine = ownPhoto(p), photo = mine || dishPhoto(p.name);
  return (
    <li className={cx("group relative flex h-40 overflow-hidden rounded-2xl border bg-surface transition-shadow hover:shadow-[0_8px_24px_-12px_rgb(0_24_26/0.35)]", on ? "border-teal" : "border-line")}>
      <div className="flex min-w-0 flex-1 flex-col p-4">
        <h3 className={cx("text-[17px] leading-snug font-semibold break-words", !p.available && "text-signal")}>
          {/* the whole card opens the details; the switch below stays its own control */}
          <button type="button" onClick={onOpen} title={p.name} className="block w-full text-left after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-teal-hi"><span className="line-clamp-2">{p.name}</span></button>
        </h3>
        <p className={cx("tnum mt-0.5 text-[17px] font-semibold", p.available ? "text-teal-hi" : "text-signal")}>{formatTzs(p.price)}</p>
        {kitchen && p.needsPrep && <p className="text-xs text-signal">{t("mn_kitchen")}</p>}
        <div className="mt-auto flex min-h-7 flex-wrap items-center gap-x-2.5 text-sm">
          {onSwitch && <span className="relative z-[1] -my-2 -ml-2 grid place-items-center p-2"><Toggle label={`${t("mn_available")}: ${p.name}`} checked={p.available} disabled={busy} onChange={onSwitch} /></span>}
          <span className={p.available ? "text-signal" : "font-medium text-crit"}>{t(p.available ? "mn_available" : "product_unavailable")}</span>
        </div>
      </div>
      {photo && <div className="relative w-36 shrink-0 bg-[radial-gradient(circle_at_50%_55%,#f1ede5,#faf8f4_70%)]"><Image key={photo} src={photo} alt="" fill sizes="160px" unoptimized={!!mine} className={cx(mine ? "object-cover" : "object-contain p-2.5 drop-shadow-[0_8px_8px_rgb(60_40_15/0.28)]", "transition-transform duration-300 group-hover:scale-[1.04]", !p.available && "opacity-45 grayscale")} /></div>}
    </li>
  );
}

/** Details beside the list on a wide screen, from the bottom on a narrow one. */
function Details({ p, cat, kitchen, boss, busy, error, onClose, onChange, onPhoto, onEdit, onDelete }: { p: Product; cat?: string; kitchen: boolean; boss: boolean; busy: boolean; error: string | null; onClose: () => void; onChange: (v: Partial<Product>) => void; onPhoto: (f: File | null) => void; onEdit: () => void; onDelete: () => void }) {
  const t = useT(), mine = ownPhoto(p), photo = mine || dishPhoto(p.name);
  const line = (label: string, hint: string, on: boolean, set: (v: boolean) => void) => <div className="flex items-center justify-between gap-4 border-t border-line py-3"><p className="text-[15px] font-medium">{label}<span className="block text-xs font-normal text-signal">{hint}</span></p><Toggle label={label} checked={on} disabled={busy || !boss} onChange={set} /></div>;
  return (
    <Sheet label={p.name} onClose={onClose}>
      {photo && <div className="relative -mx-5 -mt-5 mb-4 h-52 bg-[radial-gradient(circle_at_50%_55%,#efe9de,#faf8f4_72%)]"><Image key={photo} src={photo} alt={p.name} fill sizes="400px" unoptimized={!!mine} className={cx("object-contain", !mine && "p-3 drop-shadow-[0_12px_12px_rgb(60_40_15/0.3)]", !p.available && "opacity-45 grayscale")} /></div>}
      <p className="text-sm text-signal">{cat}</p>
      <h2 className="pr-10 text-2xl leading-tight font-semibold tracking-tight break-words">{p.name}</h2>
      <p className="tnum mt-1 text-xl font-semibold text-teal-hi">{formatTzs(p.price)} <span className="text-xs font-normal text-signal">{t("mn_vat")}</span></p>
      {boss && <div className="mt-3 flex flex-wrap items-center gap-2"><PickPhoto busy={busy} label={t(photo ? "mn_photo_change" : "mn_photo_add")} onPick={onPhoto} />{mine && <Button variant="ghost" className="min-h-11 px-3" disabled={busy} onClick={() => onPhoto(null)}>{t("mn_photo_remove")}</Button>}<p className="w-full text-xs text-signal">{t("mn_photo_hint")}</p></div>}
      {error && <div className="mt-3"><Notice tone="crit">{error}</Notice></div>}
      <div className="mt-4 border-b border-line">
        {line(t("mn_available"), t("mn_available_hint"), p.available, (v) => onChange({ available: v }))}
        {(kitchen || p.needsPrep) && line(t("mn_needs"), t("mn_needs_hint"), p.needsPrep, (v) => onChange({ needsPrep: v }))}
      </div>
      {boss ? <div className="mt-5 grid grid-cols-[1fr_auto] gap-2"><Button variant="primary" className="fp-metal min-h-12" onClick={onEdit}>{t("mn_edit")}</Button><Button className="min-h-12 text-crit" onClick={onDelete}>{t("mn_delete")}</Button></div> : <p className="mt-4 text-sm text-signal">{t("mn_view_only")}</p>}
    </Sheet>
  );
}
/** A button that opens the camera or the picture files. */
function PickPhoto({ label, busy, onPick }: { label: string; busy: boolean; onPick: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null), t = useT();
  return (
    <>
      <Button className="min-h-11" busy={busy} onClick={() => input.current?.click()}>{label}</Button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label={t("mn_photo")} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onPick(f); }} />
    </>
  );
}
function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const t = useT();
  return (
    <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="white fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-3xl p-0 text-mist sm:inset-y-4 sm:right-4 sm:left-auto sm:max-h-none sm:w-[24rem] sm:rounded-3xl shadow-2xl">
      <div className="relative p-5">
        {children}
        <Button onClick={onClose} aria-label={t("mn_close")} className="absolute top-3 right-3 w-11 rounded-full bg-surface px-0">✕</Button>
      </div>
    </dialog>
  );
}

function ProductForm({ initial, cats, onClose }: { initial: Partial<Product>; cats: Category[]; onClose: () => void }) {
  const t = useT(), [name, setName] = useState(initial.name ?? ""), [categoryId, setCategoryId] = useState(initial.categoryId ?? cats[0]?.id ?? ""), [price, setPrice] = useState(initial.price != null ? String(initial.price) : "");
  const [available, setAvailable] = useState(initial.available ?? true), [needsPrep, setNeedsPrep] = useState(initial.needsPrep ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({}), [formErr, setFormErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [id] = useState(() => initial.id ?? uuid());   // the same one on a second try, so a retry never makes a second product
  const [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null), [reading, setReading] = useState(false), now = initial.id ? ownPhoto({ id, picture: initial.picture }) || dishPhoto(initial.name ?? "") : undefined, shown = photo?.url ?? now;
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo.url); }, [photo]);
  async function pick(f: File) {
    setReading(true); setFormErr(null);
    const blob = await shrinkPhoto(f);
    if (blob) setPhoto({ blob, url: URL.createObjectURL(blob) }); else setFormErr(t("mn_photo_bad"));
    setReading(false);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!name.trim()) er.name = t("mn_err_name");
    if (!/^\d+$/.test(price)) er.price = t("mn_err_price");
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true); setFormErr(null);
    try { await api(`/products/${id}`, { method: "PUT", body: { categoryId, name: name.trim(), price: Number(price), available, needsPrep } }); }
    catch (x) { setFormErr(errMsg(x)); return setBusy(false); }
    try { if (photo) await sendPhoto(id, photo.blob); onClose(); }
    catch (x) { setFormErr(t((x as Error).message === "mn_photo_small" ? "mn_photo_small" : "mn_photo_after")); setBusy(false); }
  }
  return (
    <Modal title={t(initial.id ? "mn_edit_product" : "mn_new_product")} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        <Field label={t("mn_name")} error={errors.name}>{(id, d) => <Input id={id} aria-describedby={d} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />}</Field>
        <Field label={t("mn_category")}>{(id) => <Select id={id} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}</Field>
        <Field label={t("mn_price")} error={errors.price}>{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} />}</Field>
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture still on this device */}
          {shown && <img src={shown} alt={t("mn_photo")} className="size-20 shrink-0 rounded-xl border border-line object-cover" />}
          <div className="min-w-0 space-y-1"><PickPhoto busy={reading} label={t(shown ? "mn_photo_change" : "mn_photo_add")} onPick={pick} /><p className="text-xs text-signal">{t("mn_photo_hint")}</p></div>
        </div>
        <label className="flex items-center justify-between gap-3 text-sm"><span>{t("mn_available")}</span><Toggle label={t("mn_available")} checked={available} onChange={setAvailable} /></label>
        <label className="flex items-center justify-between gap-3 text-sm"><span>{t("mn_needs")}<span className="block text-xs text-signal">{t("mn_needs_hint")}</span></span><Toggle label={t("mn_needs")} checked={needsPrep} onChange={setNeedsPrep} /></label>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy} disabled={reading}>{t("action_save")}</Button><Button onClick={onClose}>{t("action_cancel")}</Button></div>
      </form>
    </Modal>
  );
}

function CategoryForm({ initial, nextSort, onClose }: { initial: Partial<Category>; nextSort: number; onClose: () => void }) {
  const t = useT(), [name, setName] = useState(initial.name ?? ""), [error, setError] = useState<string>(), [formErr, setFormErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError(t("mn_err_name"));
    setError(undefined); setBusy(true); setFormErr(null);
    try { await api(`/categories/${initial.id ?? uuid()}`, { method: "PUT", body: { name: name.trim(), sort: initial.sort ?? nextSort } }); onClose(); }
    catch (x) { setFormErr(errMsg(x)); setBusy(false); }
  }
  return (
    <Modal title={t(initial.id ? "mn_rename_cat" : "mn_new_cat")} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        <Field label={t("mn_name")} error={error}>{(id, d) => <Input id={id} aria-describedby={d} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus />}</Field>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>{t("action_save")}</Button><Button onClick={onClose}>{t("action_cancel")}</Button></div>
      </form>
    </Modal>
  );
}
