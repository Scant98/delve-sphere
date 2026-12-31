// Receipt and day summary as plain text, 32 characters wide, like the Android app: one text to show, share and print. Works offline.
import { formatTzs } from "../money.ts";
import { PAYMENT_METHODS, type Business, type Order } from "../types.ts";
import { methodName } from "../pay-methods.ts";
import { active, balanceOf, changeOf } from "./ops.ts";
import type { T } from "./text.ts";

const WIDTH = 32, SLIP = 24, RULE = "-".repeat(WIDTH);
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
  l.push(`${eat(o.closedAt ?? o.createdAt)} EAT`, o.type === "dine_in" ? `${t("receipt_table")}: ${table ?? "-"}` : t(o.type === "takeaway" ? "takeaway" : "counter_sale"));
  if (o.customerName) l.push(`${t("receipt_customer")}: ${o.customerName}`);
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
  for (const p of o.payments) l.push(cols(methodName(b, p.method, (x) => t(`method_${x}`)) + (p.reference ? ` (${p.reference})` : ""), formatTzs(p.amount)));
  if (o.paid > 0) l.push(cols(t("receipt_paid"), formatTzs(o.paid)));
  if (changeOf(o)) l.push(cols(t("receipt_change"), formatTzs(changeOf(o))));
  if (balanceOf(o)) l.push(cols(t("receipt_balance"), formatTzs(balanceOf(o))));
  l.push(RULE);
  if (b.receiptFooter) l.push(b.receiptFooter);
  l.push(`** ${t("receipt_not_fiscal")} **`);
  return l.join("\n");
}

/** What an earlier slip said: line id -> quantity and note, or GONE once its cancellation was printed. */
export type Printed = Readonly<Record<string, string>>;
const GONE = "cancelled", sign = (i: Order["items"][number]) => `${i.qty}|${i.note ?? ""}`;
/**
 * The order on paper for the kitchen: the waiter prints it after sending. Null while there is nothing to tell. New lines come first, then what was
 * changed or cancelled since an earlier slip, then the lines of that slip; those are not left out, because the browser does not tell whether it
 * was printed or cancelled. With nothing new it is a copy. The total only stands when every line of the order is on it.
 */
export function slipText(o: Order, table: string | undefined, staff: string | undefined, now: number, t: T, printed: Printed = {}) {
  const all = active(o), sent = all.filter((i) => i.status !== "draft"), rule = "-".repeat(SLIP);
  const gone = o.items.filter((i) => (i.voided || o.status === "void") && printed[i.id] && printed[i.id] !== GONE), fresh = sent.filter((i) => !printed[i.id]);
  const changed = sent.filter((i) => printed[i.id] && printed[i.id] !== sign(i)), before = sent.filter((i) => printed[i.id] === sign(i)), news = fresh.length + changed.length + gone.length > 0;
  if (!sent.length && !gone.length) return null;
  const lines = (l: Order["items"]) => l.flatMap((i) => [`${i.qty} x ${i.name}`, ...(i.note ? [`  ${t("note_label")}: ${i.note}`] : [])]);
  const part = (title: string, l: Order["items"]) => (l.length ? [rule, title, ...lines(l)] : []);
  const text = [
    ...(news ? [] : [`*** ${t("slip_copy")} ***`]),
    o.type === "dine_in" ? t("table_title", table ?? "-") : t(o.type === "takeaway" ? "takeaway" : "counter_sale"),
    [o.number && `${t("receipt_order")} #${o.number}`, eat(now).slice(11)].filter(Boolean).join("  "),
    ...(staff ? [`${t("slip_waiter")}: ${staff}`] : []), ...(o.customerName ? [`${t("receipt_customer")}: ${o.customerName}`] : []),
    ...(news ? [...(fresh.length ? [rule, ...lines(fresh)] : []), ...part(`** ${t("slip_changed")} **`, changed), ...part(`** ${t("slip_cancelled")} **`, gone), ...part(`(${t("slip_before")}:)`, before)] : [rule, ...lines(sent)]), rule,
    ...(o.note ? [`${t("note_label")}: ${o.note}`] : []), ...(sent.length === all.length && sent.length ? [`${t("total")}: ${formatTzs(o.total)}`] : []),
  ].join("\n");
  return { text, marks: Object.fromEntries([...sent.map((i) => [i.id, sign(i)]), ...gone.map((i) => [i.id, GONE])]) as Printed };
}

/** Takings per method with the change taken off cash, as in the reports, so they add up to the gross. */
export function takings(paid: Order[]) {
  const by: Record<string, number> = Object.fromEntries(PAYMENT_METHODS.map((m) => [m, 0]));   // the standard ones first, then the added ones as they come
  for (const o of paid) { for (const p of o.payments) by[p.method] = (by[p.method] ?? 0) + p.amount; by.cash -= changeOf(o); }
  return Object.entries(by).filter(([, n]) => n);
}
export function dayText(b: Business, today: Order[], now: number, t: T): string {
  const paid = today.filter((o) => o.status === "paid"), sum = (k: "total" | "vat" | "discount") => paid.reduce((n, o) => n + o[k], 0), by = takings(paid);
  return [b.name.toUpperCase(), t("summary_heading"), `${t("summary_date")}: ${eat(now).slice(0, 10)}`, RULE,
    cols(t("summary_paid_orders"), String(paid.length)), cols(t("summary_gross"), formatTzs(sum("total"))),
    ...(sum("vat") > 0 ? [cols(t("vat_incl", b.vatRatePercent), formatTzs(sum("vat")))] : []), cols(t("summary_discounts"), formatTzs(sum("discount"))),
    RULE, t("summary_by_method"), ...(by.length ? by.map(([m, n]) => cols(methodName(b, m, (x) => t(`method_${x}`)), formatTzs(n))) : [cols("-", formatTzs(0))]),
    RULE, `${t("summary_generated")}: ${eat(now)} EAT`].join("\n");
}
