"use client";
// Menu and order lines together: the waiter's order and the counter's new sale. Side by side on a tablet; on a phone the order is its own page.
import { useState, type ReactNode } from "react";
import { formatTzs } from "@/lib/money";
import type { Order, OrderItem, Product } from "@/lib/types";
import { Button, cx } from "../ui";
import { Ask, AskText, Chip, Icon, IconButton, INPUT, Note, State, Tzs, usePos, useT } from "./kit";
import { CustomItem } from "./custom-item";

export type Totals = Pick<Order, "total" | "vat" | "subtotal" | "discount" | "discountReason" | "vatRatePercent">;
interface Actions { add: (p: Product) => void; qty: (i: OrderItem, n: number) => void; remove: (i: OrderItem) => void; note: (i: OrderItem, v: string) => void; serve?: (l: OrderItem[]) => void; custom?: (name: string, price: number) => void }

export function Composer({ lines, totals, canVoidSent, startOnCart, locked, actions, header, footer }: {
  lines: OrderItem[]; totals: Totals; canVoidSent?: boolean; startOnCart?: boolean; locked?: boolean; actions: Actions; header?: ReactNode; footer: ReactNode;
}) {
  const t = useT(), [showCart, setShowCart] = useState(!!startOnCart), [typing, setTyping] = useState(false), count = lines.reduce((n, l) => n + l.qty, 0);
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 gap-4 px-3 pt-2 pb-3">
      <div className={cx("min-h-0 min-w-0 flex-[1.4] flex-col gap-2.5", showCart ? "hidden min-[700px]:flex" : "flex")}>
        <Menu lines={lines} onAdd={actions.add} locked={locked} onCustom={actions.custom && !locked ? () => setTyping(true) : undefined} />
        {typing && actions.custom && <CustomItem onSave={(n, p) => { setTyping(false); actions.custom!(n, p); }} onClose={() => setTyping(false)} />}
        <Button variant="primary" className="min-h-15 w-full px-5 text-base shadow-card min-[700px]:hidden" onClick={() => setShowCart(true)}>
          <span className="flex flex-1 items-center gap-3 text-left"><Icon d="cart" />{t("view_order", count)}</span><span className="tnum text-lg whitespace-nowrap">{formatTzs(totals.total)}</span>
        </Button>
      </div>
      <div className={cx("min-h-0 min-w-0 flex-1 flex-col", showCart ? "flex" : "hidden min-[700px]:flex")}>
        <button type="button" onClick={() => setShowCart(false)} className="-ml-1 flex min-h-12 items-center gap-1 self-start rounded-xl pr-3 font-medium text-teal-hi min-[700px]:hidden"><Icon d="back" />{t("back_to_menu")}</button>
        <section className="card flex min-h-0 flex-1 flex-col p-4">
          {header}
          <Lines lines={lines} canVoidSent={canVoidSent} actions={actions} />
          <div className="space-y-2.5 border-t border-line pt-3"><TotalRows o={totals} />{footer}</div>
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
      <div className="-mx-3 flex shrink-0 gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:thin]">
        <Chip on={!cat} onClick={() => setCat(null)}>{t("category_all")}</Chip>
        {v.categories.map((c) => <Chip key={c.id} on={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</Chip>)}
      </div>
      {/* The side margins give the shadows of the cards room. */}
      <div className="-mx-3 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">
        <ul className={cx("grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2.5", locked && "opacity-50")}>
          {onCustom && <li><button type="button" onClick={onCustom} className="flex h-full min-h-20 w-full touch-manipulation items-center gap-2 rounded-2xl bg-raised p-3 text-left text-[0.9375rem] leading-snug font-medium text-teal-hi transition active:scale-[0.97] active:bg-tint"><Icon d="plus" className="size-5" />{t("action_custom_item")}</button></li>}
          {shown.map((p) => {
            const n = has(p.id);
            return (
              <li key={p.id}>
                <button type="button" disabled={!p.available || locked} onClick={() => onAdd(p)} className={cx("card flex h-full min-h-20 w-full touch-manipulation flex-col justify-between gap-1.5 p-3 text-left transition active:scale-[0.97] active:bg-tint", !p.available ? "bg-transparent text-signal shadow-none" : n > 0 && "bg-tint")}>
                  <span className="flex w-full items-start justify-between gap-2"><span className="line-clamp-3 min-w-0 leading-snug font-medium break-words">{p.name}</span>{n > 0 && <span className="accent-fill tnum grid h-6 min-w-6 shrink-0 place-items-center rounded-full px-1.5 text-sm font-semibold">{n}</span>}</span>
                  <span className="flex w-full items-baseline justify-between gap-2 text-xs text-signal">{p.available ? <><span className="tnum text-[0.9375rem]">{p.price.toLocaleString("en-US")}</span>{p.needsPrep && v.business?.modules.includes("kitchen") && t("product_needs_prep")}</> : t("product_unavailable")}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {!shown.length && <Note>{t(v.products.length ? "products_none_found" : "menu_empty")}</Note>}
      </div>
    </>
  );
}

const TONE = { draft: "text-signal", new: "text-signal", preparing: "text-signal", ready: "text-teal-hi", served: "text-signal" } as const;
export const ItemState = ({ s }: { s: OrderItem["status"] }) => { const t = useT(); return <State className={cx("text-sm", TONE[s])}>{t(`item_status_${s}`)}</State>; };
const RANK = { ready: 0, preparing: 1, new: 2, served: 3, draft: 4 };

function Lines({ lines, canVoidSent, actions }: { lines: OrderItem[]; canVoidSent?: boolean; actions: Actions }) {
  const bell = usePos().business?.kitchenScreen === false;   // a cache from before the setting existed means the screen is on
  const t = useT(), [noteOf, setNoteOf] = useState<OrderItem | null>(null), [voidOf, setVoidOf] = useState<OrderItem | null>(null);
  const drafts = lines.filter((l) => l.status === "draft"), sent = lines.filter((l) => l.status !== "draft").sort((a, b) => RANK[a.status] - RANK[b.status]), ready = sent.filter((l) => l.status === "ready");
  return (
    <div className="-mx-4 min-h-24 flex-1 overflow-y-auto overscroll-contain px-4">
      {ready.length > 0 && actions.serve && (
        <div className="accent-fill mb-2 flex items-center justify-between gap-2 rounded-xl pl-4 font-semibold">
          <span className="py-1.5 leading-tight">{t("ready_to_serve_n", ready.length)}</span><button type="button" onClick={() => actions.serve!(ready)} className="min-h-12 shrink-0 pr-4 pl-2 underline underline-offset-4">{t("action_serve_all")}</button>
        </div>
      )}
      {!lines.length && <Note>{t("cart_empty")}</Note>}
      {drafts.length > 0 && <Head title={t("section_draft")} hint={t("section_draft_hint")} />}
      <ul className="divide-y divide-line">
        {drafts.map((l) => (
          <li key={l.id} className="py-2.5">
            <div className="flex items-start justify-between gap-3"><p className="min-w-0 leading-snug font-medium break-words">{l.name}</p><span className="tnum font-semibold whitespace-nowrap">{formatTzs(l.unitPrice * l.qty)}</span></div>
            {l.note && <button type="button" onClick={() => setNoteOf(l)} className="block min-h-11 w-full text-left text-sm leading-snug font-medium break-words text-warn">{t("note_prefix", l.note)}</button>}
            <div className="mt-1 flex items-center gap-1">
              <div className="tnum min-w-0 flex-1 text-sm text-signal">{l.qty > 1 && `${l.qty} × ${l.unitPrice.toLocaleString("en-US")}`}
                {!l.note && <button type="button" onClick={() => setNoteOf(l)} className="block min-h-11 w-full text-left text-teal-hi">{t("note_add")}</button>}</div>
              <IconButton icon="bin" label={`${t("action_remove")}: ${l.name}`} onClick={() => setVoidOf(l)} className="text-signal" />
              <IconButton icon="minus" label={`${t("qty_decrease")}: ${l.name}`} onClick={() => actions.qty(l, l.qty - 1)} className="bg-raised" />
              <span className="tnum min-w-8 text-center text-lg font-semibold" aria-live="polite">{l.qty}</span>
              <IconButton icon="plus" label={`${t("qty_increase")}: ${l.name}`} onClick={() => actions.qty(l, l.qty + 1)} className="bg-raised" />
            </div>
          </li>
        ))}
      </ul>
      {sent.length > 0 && <Head title={t("section_sent")} hint={canVoidSent ? undefined : t("sent_locked_hint")} />}
      <ul className="divide-y divide-line">
        {sent.map((l) => (
          <li key={l.id} className="py-2.5">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1"><p className="leading-snug font-medium break-words"><span className="tnum text-teal-hi">{l.qty}×</span> {l.name}</p>{l.note && <p className="text-sm font-medium text-warn">{t("note_prefix", l.note)}</p>}<ItemState s={l.status} /></div>
              <span className="tnum font-semibold whitespace-nowrap">{formatTzs(l.unitPrice * l.qty)}</span>
              {canVoidSent && l.status !== "served" && <IconButton icon="bin" label={`${t("action_void")}: ${l.name}`} onClick={() => setVoidOf(l)} className="-mr-2 text-signal" />}
            </div>
            {/* With the kitchen bell (no kitchen screen) the waiter marks food served when it comes back, from any sent state. */}
            {(l.status === "ready" || (bell && (l.status === "new" || l.status === "preparing"))) && actions.serve && <Button variant={l.status === "ready" ? "primary" : "secondary"} className="mt-2 min-h-12 w-full" onClick={() => actions.serve!([l])}>{t("action_mark_served")}</Button>}
          </li>
        ))}
      </ul>
      {noteOf && <AskText title={noteOf.name} label={t("note_label")} start={noteOf.note} action={t("action_save")} onSave={(n) => actions.note(noteOf, n)} onClose={() => setNoteOf(null)} />}
      {voidOf && <Ask title={t("void_item_title", voidOf.name)} text={t(voidOf.status === "draft" ? "remove_item_text" : "void_item_text")} action={t(voidOf.status === "draft" ? "action_remove" : "action_void")} onYes={() => actions.remove(voidOf)} onClose={() => setVoidOf(null)} />}
    </div>
  );
}
const Head = ({ title, hint }: { title: string; hint?: string }) => <div className="pt-2 pb-1"><h3 className="font-medium text-teal-hi">{title}</h3>{hint && <p className="text-xs text-signal">{hint}</p>}</div>;

export function TotalRows({ o }: { o: Totals }) {
  const t = useT(), now = usePos().business?.vatRatePercent ?? 0, rate = o.vatRatePercent ?? now, row = "flex justify-between gap-3 text-sm text-signal";
  return (
    <div className="space-y-1">
      {o.discount > 0 && <><p className={row}><span>{t("subtotal")}</span><span className="tnum">{formatTzs(o.subtotal)}</span></p>
        <p className={cx(row, "text-warn")}><span>{o.discountReason ? t("discount_with_reason", o.discountReason) : t("discount")}</span><span className="tnum">−{formatTzs(o.discount)}</span></p></>}
      {rate > 0 && <p className={row}><span>{t("vat_incl", rate)}</span><span className="tnum">{formatTzs(o.vat)}</span></p>}
      <p className="flex items-baseline justify-between gap-3 text-lg font-medium"><span>{t("total")}</span><Tzs n={o.total} className="text-2xl" /></p>
    </div>
  );
}

