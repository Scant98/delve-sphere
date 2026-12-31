// Receipt and day summary as plain text, 32 characters wide, like the Android app: one text to show, share and print. Works offline.
import { formatTzs } from "../money.ts";
import { onMap } from "../place.ts";
import { PAYMENT_METHODS, type Business, type Order } from "../types.ts";
import { active, balanceOf, changeOf } from "./ops.ts";
import type { T } from "./text.ts";

const WIDTH = 32, RULE = "-".repeat(WIDTH);
const cols = (a: string, b: string) => (a.length + b.length < WIDTH ? a + b.padStart(WIDTH - a.length) : `${a}\n${b.padStart(WIDTH)}`);
const minus = (n: number) => `TZS -${n.toLocaleString("en-US")}`;
const eat = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ");

export function receiptText(b: Business, o: Order, table: string | undefined, staff: string | undefined, t: T): string {
  const l: string[] = [b.name.toUpperCase()], rate = o.vatRatePercent ?? b.vatRatePercent;   // the rate it was sold at
  if (b.tin) l.push(`${t("receipt_tin")}: ${b.tin}`);
  if (b.vrn) l.push(`${t("receipt_vrn")}: ${b.vrn}`);
  if (b.address) l.push(b.address);
  if (b.phone) l.push(`${t("receipt_tel")}: ${b.phone}`);
  l.push(RULE, `${t("receipt_receipt")}: ${o.receiptNo ? `R-${String(o.receiptNo).padStart(6, "0")}` : t("receipt_pending")}`);
  if (o.number) l.push(`${t("receipt_order")}: #${o.number}`);
  l.push(`${eat(o.closedAt ?? o.createdAt)} EAT`, o.type === "dine_in" ? `${t("receipt_table")}: ${table ?? "-"}` : t(o.delivery ? "delivery" : o.type === "takeaway" ? "takeaway" : "counter_sale"));
  if (o.customerName) l.push(`${t("receipt_customer")}: ${o.customerName}`);
  if (o.delivery) l.push(o.delivery.phone, ...(o.delivery.address ? [o.delivery.address] : []));
  if (staff) l.push(`${t("receipt_served_by")}: ${staff}`);
  l.push(RULE);
  for (const i of active(o)) {
    l.push(i.name, cols(`  ${i.qty} x ${i.unitPrice.toLocaleString("en-US")}`, formatTzs(i.unitPrice * i.qty)));
    if (i.note) l.push(`  ${t("note_label")}: ${i.note}`);
  }
  l.push(RULE);
  if (o.discount > 0) l.push(cols(t("subtotal"), formatTzs(o.subtotal)), cols(t("discount") + (o.discountReason ? ` (${o.discountReason})` : ""), minus(o.discount)));
  l.push(cols(t("total"), formatTzs(o.total)));
  if (rate > 0) l.push(cols(t("vat_incl", rate), formatTzs(o.vat)));
  l.push(RULE);
  for (const p of o.payments) l.push(cols(t(`method_${p.method}`) + (p.reference ? ` (${p.reference})` : ""), formatTzs(p.amount)));
  if (o.paid > 0) l.push(cols(t("receipt_paid"), formatTzs(o.paid)));
  if (changeOf(o)) l.push(cols(t("receipt_change"), formatTzs(changeOf(o))));
  if (balanceOf(o)) l.push(cols(t("receipt_balance"), formatTzs(balanceOf(o))));
  l.push(RULE);
  if (b.receiptFooter) l.push(b.receiptFooter);
  l.push(`** ${t("receipt_not_fiscal")} **`);
  return l.join("\n");
}

/** What a rider needs at the door, short enough for a message. */
export function slipText(b: Business, o: Order, t: T): string {
  const d = o.delivery!, due = o.status === "paid" ? 0 : balanceOf(o);
  return [`${b.name}${o.number ? `, ${t("receipt_order")} #${o.number}` : ""}`, `${o.customerName ?? ""}, ${d.phone}`, [d.area, d.address].filter(Boolean).join(", "),
    ...(d.lat === undefined ? [] : [onMap({ lat: d.lat, lng: d.lng! })]), "", ...active(o).filter((i) => i.productId !== b.id).map((i) => `${i.qty} x ${i.name}`), "", due ? `${t("dl_slip_collect")}: ${formatTzs(due)}` : t("dl_slip_paid")].join("\n");
}

/** Takings per method with the change taken off cash, as in the reports, so they add up to the gross. */
export function takings(paid: Order[]) {
  const by = Object.fromEntries(PAYMENT_METHODS.map((m) => [m, 0]));
  for (const o of paid) { for (const p of o.payments) by[p.method] += p.amount; by.cash -= changeOf(o); }
  return PAYMENT_METHODS.filter((m) => by[m]).map((m) => [m, by[m]] as const);
}
export function dayText(b: Business, today: Order[], now: number, t: T): string {
  const paid = today.filter((o) => o.status === "paid"), sum = (k: "total" | "vat" | "discount") => paid.reduce((n, o) => n + o[k], 0), by = takings(paid);
  return [b.name.toUpperCase(), t("summary_heading"), `${t("summary_date")}: ${eat(now).slice(0, 10)}`, RULE,
    cols(t("summary_paid_orders"), String(paid.length)), cols(t("summary_gross"), formatTzs(sum("total"))),
    ...(sum("vat") > 0 ? [cols(t("vat_incl", b.vatRatePercent), formatTzs(sum("vat")))] : []), cols(t("summary_discounts"), formatTzs(sum("discount"))),
    RULE, t("summary_by_method"), ...(by.length ? by.map(([m, n]) => cols(t(`method_${m}`), formatTzs(n))) : [cols("-", formatTzs(0))]),
    RULE, `${t("summary_generated")}: ${eat(now)} EAT`].join("\n");
}
