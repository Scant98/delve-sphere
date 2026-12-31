// Service Desk: what the till says about a problem. Fixed rules over the order's own times; nothing is invented and nothing is sent by itself.
import type { Issue, Order } from "../types.ts";
import type { T } from "./text.ts";

const MIN = 60_000;
/** Minutes without an answer after which a problem is shown as late. */
export const LATE = 5 * MIN;

/** The facts a person needs before answering, in one short list. */
export function summary(i: Issue, o: Order | undefined, t: T, money: (n: number) => string, now: number): string[] {
  const l: string[] = [], items = (o?.items ?? []).filter((x) => !x.voided), about = i.item ? items.filter((x) => x.name === i.item) : items, sent = about.map((x) => x.sentAt).filter((x): x is number => !!x), ready = about.map((x) => x.readyAt).filter((x): x is number => !!x), mins = (ms: number) => Math.max(0, Math.round(ms / MIN));
  l.push(`${t(`hd_k_${i.kind}`)}${i.item ? `: ${i.item}` : ""}`);
  if (o) l.push(t("hd_s_order", o.number, items.map((x) => `${x.qty} × ${x.name}`).join(", ")));
  if (sent.length) {
    const first = Math.min(...sent), last = ready.length === sent.length ? Math.max(...ready) : 0;
    // Food that stood ready before the complaint got cold on the pass, not in the kitchen.
    l.push(last ? t("hd_s_ready", mins(last - first), mins(i.at - last)) : t("hd_s_cooking", mins(now - first)));
  }
  if (o?.promise) l.push(t(o.promise.to < i.at ? "hd_s_promise_late" : "hd_s_promise", new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dar_es_Salaam" }).format(o.promise.to)));
  if (o) l.push(t(o.status === "paid" ? "hd_s_paid" : "hd_s_bill", money(o.total)));
  if (i.again) l.push(t("hd_s_again", i.again));
  if (i.reopened) l.push(t("hd_s_reopened", i.reopened));
  return l;
}
/** In the guest's language. A second try after "not yet" says so. */
export const draft = (i: Issue, t: T) => (i.reopened ? `${t("hd_d_again")} ` : "") + t(`hd_d_${i.kind}`, i.item ?? t("hd_d_food"));
