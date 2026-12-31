"use client";
import { cx, Button } from "../ui";
import { canPay } from "@/lib/pos/ops";
import type { Order } from "@/lib/types";
import { engine, usePos, useRun, useT } from "./kit";

/** Where an order made without a good connection has got to: this device, the kitchen, DELVE. Nothing is shown for orders that never had to wait. */
export function TrailSteps({ o }: { o: Order }) {
  const t = useT(), v = usePos(), run = useRun(), x = v.trails[o.id], who = v.waits[o.id];
  if (who) return (
    <div role="status" className="rounded-xl border border-warn bg-warn/10 px-4 py-3">
      <p className="font-medium text-warn">{t("tr_other", who)}</p>
      {canPay(v.me!.role) && <><p className="text-sm text-signal">{t("tr_other_help", who)}</p><Button className="mt-2 min-h-12" disabled={v.conn !== "live"} onClick={() => run(() => engine().take(o.id), "tr_taken")}>{t("tr_take")}</Button></>}
    </div>
  );
  if (!x) return null;
  const steps = [{ on: true, text: t("tr_saved") }, ...(x.food ? [{ on: x.kitchen !== "no", text: t(x.kitchen === "got" ? "tr_kitchen" : x.kitchen === "sent" ? "tr_kitchen_sent" : "tr_kitchen_no") }] : []), { on: x.cloud, text: t(x.cloud ? "tr_cloud" : "tr_cloud_no") }];
  return (
    <ol role="status" aria-label={t("tr_label")} className="grid auto-cols-fr grid-flow-col gap-2 rounded-xl border border-line bg-surface px-3 py-3">
      {steps.map((s, i) => (
        <li key={i} className={cx("relative pt-7 text-sm leading-tight", s.on ? "font-medium text-mist" : "text-warn")}>
          {i < steps.length - 1 && <span aria-hidden className="absolute top-2.5 right-0 left-8 h-0.5 bg-line" />}
          <span aria-hidden className={cx("absolute top-0 left-0 grid size-5.5 place-items-center keep-line rounded-full border-2 text-xs font-bold", s.on ? "border-teal bg-teal text-on-accent" : "border-warn")}>{s.on ? "✓" : ""}</span>{s.text}
        </li>
      ))}
    </ol>
  );
}
