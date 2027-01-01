"use client";
import { useState } from "react";
import type { Order } from "@/lib/types";
import { Button, Modal } from "../ui";
import { CustomItem } from "./custom-item";
import { Chip, engine, Icon, INPUT, usePos, useRun, useT } from "./kit";

/** Cashier and manager: add items to an order that is still open or waiting for payment, for example a drink asked for at the end. Each item goes to the kitchen at once; drinks are served straight away. */
export function AddItems({ o, onClose }: { o: Order; onClose: () => void }) {
  const t = useT(), v = usePos(), run = useRun();
  const [cat, setCat] = useState<string | null>(null), [q, setQ] = useState(""), [typing, setTyping] = useState(false);
  const find = q.trim().toLowerCase();
  const shown = v.products.filter((p) => p.available && (!cat || p.categoryId === cat) && (!find || p.name.toLowerCase().includes(find)));
  const has = (id: string) => o.items.reduce((n, i) => n + (!i.voided && i.productId === id ? i.qty : 0), 0);
  const add = (productId: string) => run(() => engine().addAndSend(o.id, productId));
  return (
    <Modal title={t("add_items_title")} onClose={onClose} sticky>
      <div className="space-y-3">
        <p className="text-sm text-signal">{t("add_items_hint")}</p>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_products")} aria-label={t("search_products")} className={INPUT} />
        <Button className="min-h-12 w-full" onClick={() => setTyping(true)}><Icon d="plus" className="size-5" />{t("action_custom_item")}</Button>
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:thin]">
          <Chip on={!cat} onClick={() => setCat(null)}>{t("category_all")}</Chip>
          {v.categories.map((c) => <Chip key={c.id} on={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</Chip>)}
        </div>
        <ul className="-mx-2 max-h-[45dvh] divide-y divide-line overflow-y-auto overscroll-contain px-2">
          {shown.map((p) => { const n = has(p.id); return (
            <li key={p.id}>
              <button type="button" onClick={() => add(p.id)} className="flex min-h-14 w-full items-center gap-3 rounded-lg px-1 text-left active:bg-tint">
                <span className="min-w-0 flex-1 leading-snug font-medium break-words">{p.name}</span>{n > 0 && <span className="accent-fill tnum grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-sm font-semibold">{n}</span>}<span className="tnum text-signal">{p.price.toLocaleString("en-US")}</span><Icon d="plus" className="size-5 text-teal-hi" />
              </button>
            </li>
          ); })}
        </ul>
        {!shown.length && <p className="py-6 text-center text-signal">{t("products_none_found")}</p>}
        <Button variant="primary" className="min-h-12 w-full" onClick={onClose}>{t("action_done")}</Button>
      </div>
      {typing && <CustomItem onSave={(n, p) => { if (run(() => engine().addCustomAndSend(o.id, n, p))) setTyping(false); }} onClose={() => setTyping(false)} />}
    </Modal>
  );
}
