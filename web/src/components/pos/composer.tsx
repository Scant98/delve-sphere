"use client";
// Menu and order lines together: the waiter's order and the counter's new sale. Side by side on a tablet; on a phone the order is its own page.
import { useState, type ReactNode } from "react";
import { formatTzs } from "@/lib/money";
import type { Order, OrderItem, Product } from "@/lib/types";
import { Badge, Button, cx } from "../ui";
import { Ask, AskText, Chip, Icon, IconButton, INPUT, Note, usePos, useT } from "./kit";
import { CustomItem } from "./custom-item";

export type Totals = Pick<Order, "total" | "vat" | "subtotal" | "discount" | "discountReason">;
interface Actions { add: (p: Product) => void; qty: (i: OrderItem, n: number) => void; remove: (i: OrderItem) => void; note: (i: OrderItem, v: string) => void; serve?: (l: OrderItem[]) => void; custom?: (name: string, price: number) => void }

export function Composer({ lines, totals, canVoidSent, startOnCart, locked, actions, header, footer }: {
  lines: OrderItem[]; totals: Totals; canVoidSent?: boolean; startOnCart?: boolean; locked?: boolean; actions: Actions; header?: ReactNode; footer: ReactNode;
}) {
  const t = useT(), [showCart, setShowCart] = useState(!!startOnCart), [typing, setTyping] = useState(false), count = lines.reduce((n, l) => n + l.qty, 0);
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 gap-3 px-3 pt-2 pb-3">
      <div className={cx("min-h-0 min-w-0 flex-[1.4] flex-col gap-2", showCart ? "hidden min-[700px]:flex" : "flex")}>
        <Menu lines={lines} onAdd={actions.add} locked={locked} onCustom={actions.custom && !locked ? () => setTyping(true) : undefined} />
        {typing && actions.custom && <CustomItem onSave={(n, p) => { setTyping(false); actions.custom!(n, p); }} onClose={() => setTyping(false)} />}
        <Button variant="primary" className="min-h-15 w-full justify-between px-5 text-base min-[700px]:hidden" onClick={() => setShowCart(true)}>
          <span className="flex items-center gap-3"><Icon d="cart" />{t("view_order", count)}</span><span className="tnum">{formatTzs(totals.total)}</span>
        </Button>
      </div>
      <div className={cx("min-h-0 min-w-0 flex-1 flex-col", showCart ? "flex" : "hidden min-[700px]:flex")}>
        <button type="button" onClick={() => setShowCart(false)} className="flex min-h-12 items-center gap-1 self-start pr-3 font-medium text-teal-hi min-[700px]:hidden"><Icon d="back" />{t("back_to_menu")}</button>
        <section className="flex min-h-0 flex-1 flex-col rounded-2xl border border-line bg-surface p-3">
          {header}
          <Lines lines={lines} canVoidSent={canVoidSent} actions={actions} />
          <div className="space-y-2 border-t border-line pt-3"><TotalRows o={totals} />{footer}</div>
        </section>
      </div>
    </div>
  );
}

function Menu({ lines, onAdd, locked, onCustom }: { lines: OrderItem[]; onAdd: (p: Product) => void; locked?: boolean; onCustom?: () => void }) {
  const t = useT(), v = usePos(), [cat, setCat] = useState<string | null>(null), [q, setQ] = useState("");
  const find = q.trim().toLowerCase(), shown = v.products.filter((p) => (!cat || p.categoryId === cat) && (!find || p.name.toLowerCase().includes(find)));
  const has = (id: string) => lines.reduce((n, l) => n + (l.status === "draft" && l.productId === id ? l.qty : 0), 0);
  return (
    <>
      <div className="relative">
        <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-signal"><Icon d="search" className="size-5" /></span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_products")} aria-label={t("search_products")} className={cx(INPUT, "pl-11")} />
      </div>
      {onCustom && <Button className="min-h-12 w-full" onClick={onCustom}><Icon d="plus" className="size-5" />{t("action_custom_item")}</Button>}
      <div className="-mx-3 flex shrink-0 gap-2 overflow-x-auto px-3 pb-1">
        <Chip on={!cat} onClick={() => setCat(null)}>{t("category_all")}</Chip>
        {v.categories.map((c) => <Chip key={c.id} on={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</Chip>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {shown.length === 0 ? <Note>{t(v.products.length ? "products_none_found" : "menu_empty")}</Note> : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
            {shown.map((p) => {
              const n = has(p.id);
              return (
                <li key={p.id}>
                  <button type="button" disabled={!p.available || locked} onClick={() => onAdd(p)} className={cx("flex h-full min-h-24 w-full touch-manipulation flex-col gap-1 rounded-2xl border p-3 text-left transition-colors active:bg-teal/25 disabled:opacity-45", n ? "border-teal bg-teal/15" : "border-line bg-surface")}>
                    <span className="flex w-full items-start justify-between gap-2"><span className="line-clamp-2 leading-snug font-medium">{p.name}</span>{n > 0 && <span className="tnum rounded-full bg-teal px-2 text-sm font-semibold text-on-accent">{n}</span>}</span>
                    <span className="tnum mt-auto text-teal-hi">{formatTzs(p.price)}</span>
                    {!p.available ? <span className="text-xs text-crit">{t("product_unavailable")}</span> : p.needsPrep && v.business?.modules.includes("kitchen") && <span className="text-xs text-signal">{t("product_needs_prep")}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

const TONE = { draft: "neutral", new: "warn", preparing: "warn", ready: "teal", served: "neutral" } as const;
export const ItemBadge = ({ s }: { s: OrderItem["status"] }) => { const t = useT(); return <Badge tone={TONE[s]}>{t(`item_status_${s}`)}</Badge>; };
const RANK = { ready: 0, preparing: 1, new: 2, served: 3, draft: 4 };

function Lines({ lines, canVoidSent, actions }: { lines: OrderItem[]; canVoidSent?: boolean; actions: Actions }) {
  const bell = usePos().business?.kitchenScreen === false;   // a cache from before the setting existed means the screen is on
  const t = useT(), [noteOf, setNoteOf] = useState<OrderItem | null>(null), [voidOf, setVoidOf] = useState<OrderItem | null>(null);
  const drafts = lines.filter((l) => l.status === "draft"), sent = lines.filter((l) => l.status !== "draft").sort((a, b) => RANK[a.status] - RANK[b.status]), ready = sent.filter((l) => l.status === "ready");
  return (
    <div className="min-h-24 flex-1 overflow-y-auto overscroll-contain">
      {ready.length > 0 && actions.serve && (
        <div className="mb-2 flex items-center justify-between gap-2 rounded-xl bg-teal pl-4 text-sm font-semibold text-on-accent">
          {t("ready_to_serve_n", ready.length)}<button type="button" onClick={() => actions.serve!(ready)} className="min-h-12 px-4 underline underline-offset-4">{t("action_serve_all")}</button>
        </div>
      )}
      {!lines.length && <Note>{t("cart_empty")}</Note>}
      {drafts.length > 0 && <Head title={t("section_draft")} hint={t("section_draft_hint")} />}
      <ul className="divide-y divide-line">
        {drafts.map((l) => (
          <li key={l.id} className="py-2">
            <div className="flex items-center gap-1">
              <div className="min-w-0 flex-1"><p className="leading-snug font-medium">{l.name}</p><p className="tnum text-sm text-signal">{formatTzs(l.unitPrice)}</p></div>
              <IconButton icon="minus" label={`${t("qty_decrease")}: ${l.name}`} onClick={() => actions.qty(l, l.qty - 1)} className="border border-line" />
              <span className="tnum min-w-9 text-center text-lg font-semibold" aria-live="polite">{l.qty}</span>
              <IconButton icon="plus" label={`${t("qty_increase")}: ${l.name}`} onClick={() => actions.qty(l, l.qty + 1)} className="border border-line" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <button type="button" onClick={() => setNoteOf(l)} className={cx("min-h-11 min-w-0 flex-1 truncate text-left text-sm underline-offset-4 hover:underline", l.note ? "text-warn" : "text-signal")}>{l.note ? t("note_prefix", l.note) : t("note_add")}</button>
              <button type="button" onClick={() => setVoidOf(l)} className="min-h-11 px-2 text-sm text-signal hover:text-crit">{t("action_remove")}</button>
              <span className="tnum font-medium">{formatTzs(l.unitPrice * l.qty)}</span>
            </div>
          </li>
        ))}
      </ul>
      {sent.length > 0 && <Head title={t("section_sent")} hint={canVoidSent ? undefined : t("sent_locked_hint")} />}
      <ul className="divide-y divide-line">
        {sent.map((l) => (
          <li key={l.id} className="py-2">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1"><p className="leading-snug font-medium"><span className="tnum text-teal-hi">{l.qty}×</span> {l.name}</p>{l.note && <p className="text-sm text-warn">{t("note_prefix", l.note)}</p>}</div>
              <div className="text-right"><p className="tnum font-medium">{formatTzs(l.unitPrice * l.qty)}</p><ItemBadge s={l.status} /></div>
              {canVoidSent && l.status !== "served" ? <IconButton icon="bin" label={`${t("action_void")}: ${l.name}`} onClick={() => setVoidOf(l)} /> : <span className="px-3 text-signal" title={t("item_locked")}><Icon d="lock" className="size-4" /></span>}
            </div>
            {/* With the kitchen bell (no kitchen screen) the waiter marks food served when it comes back, from any sent state. */}
            {(l.status === "ready" || (bell && (l.status === "new" || l.status === "preparing"))) && actions.serve && <Button variant="primary" className="mt-2 min-h-12 w-full" onClick={() => actions.serve!([l])}>{t("action_mark_served")}</Button>}
          </li>
        ))}
      </ul>
      {noteOf && <AskText title={noteOf.name} label={t("note_label")} start={noteOf.note} action={t("action_save")} onSave={(n) => actions.note(noteOf, n)} onClose={() => setNoteOf(null)} />}
      {voidOf && <Ask title={t("void_item_title", voidOf.name)} text={t(voidOf.status === "draft" ? "remove_item_text" : "void_item_text")} action={t(voidOf.status === "draft" ? "action_remove" : "action_void")} onYes={() => actions.remove(voidOf)} onClose={() => setVoidOf(null)} />}
    </div>
  );
}
const Head = ({ title, hint }: { title: string; hint?: string }) => <div className="pt-2"><h3 className="text-sm font-semibold text-teal-hi">{title}</h3>{hint && <p className="text-xs text-signal">{hint}</p>}</div>;

export function TotalRows({ o }: { o: Totals }) {
  const t = useT(), rate = usePos().business?.vatRatePercent ?? 0, row = "flex justify-between gap-3 text-sm text-signal";
  return (
    <div className="space-y-0.5">
      {o.discount > 0 && <><p className={row}><span>{t("subtotal")}</span><span className="tnum">{formatTzs(o.subtotal)}</span></p>
        <p className={cx(row, "text-warn")}><span>{o.discountReason ? t("discount_with_reason", o.discountReason) : t("discount")}</span><span className="tnum">−{formatTzs(o.discount)}</span></p></>}
      {rate > 0 && <p className={row}><span>{t("vat_incl", rate)}</span><span className="tnum">{formatTzs(o.vat)}</span></p>}
      <p className="flex justify-between gap-3 text-xl font-semibold"><span>{t("total")}</span><span className="tnum">{formatTzs(o.total)}</span></p>
    </div>
  );
}

