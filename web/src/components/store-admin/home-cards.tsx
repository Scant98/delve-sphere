"use client";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import { api, errMsg } from "@/lib/client";
import type { AdminProduct, Banner, BannerSection } from "@/lib/store";
import { Badge, Button, Confirm, Field, Input, Modal, Notice, PageHeader, Select, Toggle } from "../ui";
import { useAdmin, Waiting } from "./console";
import { DropArea, sendPicture } from "./pictures";

const SECTIONS: Record<BannerSection, { name: string; hint: string }> = {
  new: { name: "What’s new", hint: "The row of tall cards at the top. Best picture: upright, about 800 x 1000." },
  wide: { name: "Two big panels", hint: "The middle of the page. Best picture: wide, about 1200 x 850." },
  support: { name: "Help and services", hint: "Three cards near the bottom." },
};
export function HomeCards() {
  const { data, setData, error, reload } = useAdmin<{ banners: Banner[] }>("/admin/store/banners"), products = useAdmin<{ products: AdminProduct[] }>("/admin/store/products");
  const [open, setOpen] = useState<{ id?: string; section: BannerSection } | null>(null), [failed, setFailed] = useState("");
  if (!data || !products.data) return <Waiting error={error ?? products.error} reload={() => { reload(); products.reload(); }} />;
  const put = (b: Banner) => setData((d) => d && { banners: d.banners.some((x) => x.id === b.id) ? d.banners.map((x) => (x.id === b.id ? b : x)) : [...d.banners, b] });
  const move = async (id: string, way: "up" | "down") => { setFailed(""); try { await api(`/admin/store/banners/${id}`, { method: "PATCH", body: { move: way } }); reload(); } catch (e) { setFailed(errMsg(e)); } };
  return (
    <>
      <PageHeader title="Home page" sub="The big cards on the shop's first page. Changes show at once." />
      {failed && <Notice tone="crit">{failed}</Notice>}
      {(Object.keys(SECTIONS) as BannerSection[]).map((s) => {
        const list = data.banners.filter((b) => b.section === s);
        return (
          <section key={s} className="mb-8">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><h2 className="text-lg font-semibold">{SECTIONS[s].name}</h2><p className="text-sm text-signal">{SECTIONS[s].hint}</p></div><Button small onClick={() => setOpen({ section: s })}>Add card</Button></div>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {list.map((b, i) => (
                <li key={b.id} className="overflow-hidden rounded-2xl border border-line bg-surface">
                  <button type="button" className="block w-full text-left" onClick={() => setOpen({ id: b.id, section: s })}>
                    <span className="grid h-36 place-items-center overflow-hidden bg-[#e9ebf0]">{b.picture ? <Image src={b.picture.url} alt="" width={b.picture.width} height={b.picture.height} unoptimized className={b.picture.own ? "h-36 w-full object-cover" : "max-h-32 w-auto object-contain mix-blend-multiply"} /> : <span className="text-sm text-[#50565e]">No picture</span>}</span>
                    <span className="block px-3 pt-3"><strong className="block truncate">{b.title}</strong><span className="block truncate text-sm text-signal">{b.tag || b.body || b.href}</span></span>
                  </button>
                  <div className="flex items-center gap-1 px-2 pb-2">{!b.active && <Badge tone="warn">Hidden</Badge>}<Button small variant="ghost" className="ml-auto" disabled={i === 0} aria-label={`Move ${b.title} earlier`} onClick={() => move(b.id, "up")}>←</Button><Button small variant="ghost" disabled={i === list.length - 1} aria-label={`Move ${b.title} later`} onClick={() => move(b.id, "down")}>→</Button></div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {open && <CardEditor key={open.id ?? "new"} section={open.section} banner={data.banners.find((b) => b.id === open.id)} products={products.data.products} onSaved={(b) => { put(b); setOpen({ id: b.id, section: b.section }); }} onDeleted={() => { setData({ banners: data.banners.filter((b) => b.id !== open.id) }); setOpen(null); }} onClose={() => setOpen(null)} />}
    </>
  );
}
function CardEditor({ section, banner: b, products, onSaved, onDeleted, onClose }: { section: BannerSection; banner?: Banner; products: AdminProduct[]; onSaved: (b: Banner) => void; onDeleted: () => void; onClose: () => void }) {
  const [f, setF] = useState({ tag: b?.tag ?? "", title: b?.title ?? "", body: b?.body ?? "", cta: b?.cta ?? "", href: b?.href ?? "", productId: b?.productId ?? "", active: b?.active ?? true });
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ tone: "crit" | "teal"; text: string }>(), [removing, setRemoving] = useState(false);
  const run = async (job: () => Promise<string | void>) => { setBusy(true); setMsg(undefined); try { const t = await job(); if (t) setMsg({ tone: "teal", text: t }); } catch (e) { setMsg({ tone: "crit", text: errMsg(e) }); } finally { setBusy(false); } };
  const save = (e: FormEvent) => { e.preventDefault(); run(async () => { onSaved((await api<{ banner: Banner }>(b ? `/admin/store/banners/${b.id}` : "/admin/store/banners", { method: b ? "PATCH" : "POST", body: { ...f, section, productId: f.productId || null } })).banner); return "Saved."; }); };
  const text = (k: "tag" | "title" | "body" | "cta" | "href", label: string, max: number, hint?: string) => <Field label={label} hint={hint}>{(id, d) => <Input id={id} aria-describedby={d} maxLength={max} required={k === "title" || k === "href"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</Field>;
  return (
    <Modal title={b ? "Edit card" : "Add card"} onClose={onClose} wide sticky>
      <div className="space-y-4">
        {b ? (
          <DropArea label="Change the picture" busy={busy} multiple={false} className="min-h-44 overflow-hidden bg-[#e9ebf0] p-2 text-[#212427]" onFiles={([file]) => run(async () => { onSaved((await sendPicture<{ banner: Banner }>(`/admin/store/banners/${b.id}`, file, "PUT")).banner); return "Picture changed."; })}>
            {b.picture && <Image src={b.picture.url} alt="" width={b.picture.width} height={b.picture.height} unoptimized className="max-h-52 w-auto object-contain" />}<span className="py-2">Click or drop a picture here to change it</span>
          </DropArea>
        ) : <p className="text-sm text-signal">Save the card first, then add its own picture. Until then it uses the picture of the product you choose.</p>}
        {b?.picture?.own && <Button small disabled={busy} onClick={() => run(async () => { await api(`/admin/store/pictures/${b.picture!.id}`, { method: "DELETE" }); onSaved((await api<{ banners: Banner[] }>("/admin/store/banners")).banners.find((x) => x.id === b.id)!); })}>Remove this picture and use the product&rsquo;s</Button>}
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Product" hint="Fills in the link and the picture.">{(id, d) => <Select id={id} aria-describedby={d} value={f.productId} onChange={(e) => { const p = products.find((x) => x.id === e.target.value); setF({ ...f, productId: e.target.value, ...(p ? { href: `/hardware/p/${p.id}`, title: f.title || `${p.brand} ${p.model}`.trim() } : {}) }); }}><option value="">None</option>{products.map((p) => <option key={p.id} value={p.id}>{p.brand} {p.model}</option>)}</Select>}</Field>
            {text("href", "Where it goes", 300, "A page like /hardware/c/wifi, a https:// link, or the word whatsapp.")}
            {text("tag", "Small label above the title", 40)}{text("title", "Title", 80)}
          </div>
          {text("body", "Text", 200)}{section === "wide" && text("cta", "Button", 30)}
          <span className="flex items-center gap-2 text-sm"><Toggle label="Show on the home page" checked={f.active} onChange={(v) => setF({ ...f, active: v })} />Show on the home page</span>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Save</Button><Button onClick={onClose}>Close</Button>{b && <Button variant="ghost" className="ml-auto text-crit" onClick={() => setRemoving(true)}>Delete card</Button>}</div>
        </form>
      </div>
      {removing && b && <Confirm title="Delete card" message={`“${b.title}” is removed from the home page.`} action="Delete" busy={busy} onClose={() => setRemoving(false)} onConfirm={() => run(async () => { await api(`/admin/store/banners/${b.id}`, { method: "DELETE" }); onDeleted(); })} />}
    </Modal>
  );
}
