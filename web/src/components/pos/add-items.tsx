"use client";
import { useState } from "react";
import { formatTzs } from "@/lib/money";
import type { Order } from "@/lib/types";
import { Button, Modal } from "../ui";
import { Chip, engine, INPUT, usePos, useRun, useT } from "./kit";

/** Cashier and manager: add items to an order that is still open or waiting for payment, for example a drink asked for at the end. Each item goes to the kitchen at once; drinks are served straight away. */
export function AddItems({ o, onClose }: { o: Order; onClose: () => void }) {
  const t = useT(), v = usePos(), run = useRun();
  const [cat, setCat] = useState<string | null>(null), [q, setQ] = useState("");
  const find = q.trim().toLowerCase();
  const shown = v.products.filter((p) => p.available && (!cat || p.categoryId === cat) && (!find || p.name.toLowerCase().includes(find)));
  const add = (productId: string) => run(() => { engine().add(o.id, productId); engine().sendToKitchen(o.id); });
  return (
    <Modal title={t("add_items_title")} onClose={onClose} sticky>
      <div className="space-y-3">
        <p className="text-sm text-signal">{t("add_items_hint")}</p>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_products")} aria-label={t("search_products")} className={INPUT} />
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1">
          <Chip on={!cat} onClick={() => setCat(null)}>{t("category_all")}</Chip>
          {v.categories.map((c) => <Chip key={c.id} on={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</Chip>)}
        </div>
        <ul className="grid max-h-[60vh] gap-2 overflow-y-auto sm:grid-cols-2">
          {shown.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => add(p.id)} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl border border-line bg-raised px-4 text-left active:bg-teal/20">
                <span className="font-medium">{p.name}</span><span className="tnum text-signal">{formatTzs(p.price)}</span>
              </button>
            </li>
          ))}
        </ul>
        <Button variant="ghost" className="min-h-11 w-full" onClick={onClose}>{t("action_done")}</Button>
      </div>
    </Modal>
  );
}
