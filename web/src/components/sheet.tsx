"use client";
import "./white.css";
import type { ReactNode } from "react";
import { useT } from "./pos/kit";
import { Button } from "./ui";

/** Details at the side of a wide screen, from the bottom on a narrow one. `bare`: the content brings its own close button. */
export function Sheet({ label, onClose, bare, children }: { label: string; onClose: () => void; bare?: boolean; children: ReactNode }) {
  const t = useT();
  return (
    <dialog ref={(d) => { if (d && !d.open) d.showModal(); }} aria-label={label} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="white fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none overflow-y-auto rounded-t-3xl p-0 text-mist sm:inset-y-4 sm:right-4 sm:left-auto sm:max-h-none sm:w-[24rem] sm:rounded-3xl shadow-2xl">
      <div className="relative p-5">
        {children}
        {!bare && <Button onClick={onClose} aria-label={t("mn_close")} className="absolute top-3 right-3 w-11 rounded-full bg-surface px-0">✕</Button>}
      </div>
    </dialog>
  );
}
