"use client";
import { useState } from "react";
import { Button, Modal } from "../ui";
import { BIG, INPUT, useT } from "./kit";

/** A line typed at the till for something not on the menu: its name and price as the waiter writes them. It goes to the kitchen like any other item. */
export function CustomItem({ onSave, onClose }: { onSave: (name: string, price: number) => void; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState(""), [price, setPrice] = useState("");
  const n = name.trim(), p = Number(price);
  const ok = n.length > 0 && n.length <= 60 && /^\d{1,10}$/.test(price) && p >= 1 && p <= 1_000_000_000;
  return (
    <Modal title={t("custom_title")} onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(n, p); }}>
        <p className="text-sm text-signal">{t("custom_hint")}</p>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">{t("custom_name")}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus autoComplete="off" className={INPUT} />
        </label>
        <label className="block space-y-1.5">
          <span className="text-sm font-medium">{t("custom_price")}</span>
          <input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.slice(0, 12))} className={INPUT} />
        </label>
        <Button variant="primary" type="submit" className={BIG} disabled={!ok}>{t("custom_add")}</Button>
      </form>
    </Modal>
  );
}
