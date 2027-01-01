// The receipt, the kitchen slip and the day summary of the web till. Works offline.
import { formatTzs } from "../money.ts";
import { PAYMENT_METHODS, type Business, type Order } from "../types.ts";
import { methodName } from "../pay-methods.ts";
import { active, balanceOf, changeOf } from "./ops.ts";
import type { T } from "./text.ts";

const WIDTH = 32, SLIP = 24, RULE = "-".repeat(WIDTH);
const cols = (a: string, b: string) => (a.length + b.length < WIDTH ? a + b.padStart(WIDTH - a.length) : `${a}\n${b.padStart(WIDTH)}`);
const num = (n: number) => n.toLocaleString("en-US");
const eat = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ");

/** A line with an amount. `detail` is what stands behind the label in brackets: the reason of a discount, the reference of a payment. */
export interface ReceiptRow { label: string; detail?: string; amount: string }
/** What a receipt says, in the order it says it. Drawn as paper (components/receipt-paper.tsx) and as text to share (`receiptText`). */
export interface ReceiptModel {
  name: string; about: string[]; ids: string[];
  title: string; order?: string; place?: string; date: string; people: string[];
  head: { qty: string; item: string; amount: string };
  items: { qty: string; name: string; unit?: string; note?: string; amount: string }[];
  sums: ReceiptRow[]; total: ReceiptRow; vat?: ReceiptRow; payments: ReceiptRow[]; due?: ReceiptRow;
  paid?: string; footer: string[]; notice: string;
}
type Seller = Pick<Business, "name" | "tin" | "vrn" | "address" | "phone" | "receiptFooter" | "vatRatePercent" | "paymentMethods" | "payMethods">;
type Sold = Pick<Order, "number" | "type" | "status" | "customerName" | "subtotal" | "discount" | "discountReason" | "total" | "vat" | "vatRatePercent" | "paid" | "updatedAt" | "closedAt" | "receiptNo">
  & { items: Pick<Order["items"][number], "name" | "qty" | "unitPrice" | "note" | "voided">[]; payments: Pick<Order["payments"][number], "method" | "amount" | "reference">[] };

const given = (text?: string) => text?.trim() || undefined, all = (...l: (string | undefined)[]) => l.filter((x): x is string => !!x);
/** The one place that decides what is on the receipt. The Android app builds the same in Receipt.kt: keep them in step. */
export function receiptModel(b: Seller, o: Sold, table: string | undefined, staff: string | undefined, t: T): ReceiptModel {
  const paid = o.status === "paid", rate = o.vatRatePercent ?? b.vatRatePercent;   // the rate it was sold at
  const upper = (key: string) => t(key).toUpperCase(), word = t("receipt_table"), at = o.closedAt ?? o.updatedAt, [y, m, d] = eat(at).slice(0, 10).split("-").map(Number);
  const number = o.receiptNo ? `R-${String(o.receiptNo).padStart(6, "0")}` : `(${t("receipt_pending")})`;   // paid offline: the server gives the number later
  return {
    name: b.name.toUpperCase(), about: all(given(b.address), given(b.phone) && `${t("receipt_tel")} ${b.phone}`),
    ids: all(given(b.tin) && `${t("receipt_tin")} ${b.tin}`, given(b.vrn) && `${t("receipt_vrn")} ${b.vrn}`),
    title: paid ? `${upper("receipt_receipt")} ${number}` : upper("receipt_bill"), order: o.number ? `${t("receipt_order")} #${o.number}` : undefined,
    place: o.type !== "dine_in" ? t(o.type === "takeaway" ? "takeaway" : "counter_sale") : table && (table.toLowerCase().startsWith(word.toLowerCase()) ? table : `${word} ${table}`),
    date: `${d} ${t("receipt_months").split(" ")[m - 1]} ${y} ${eat(at).slice(11)}`,
    people: all(given(o.customerName) && `${t("receipt_customer")}: ${o.customerName}`, given(staff) && `${t("receipt_served_by")} ${staff}`),
    head: { qty: upper("receipt_qty"), item: upper("receipt_item"), amount: upper("pay_amount") },
    items: o.items.filter((i) => !i.voided).map((i) => ({
      qty: String(i.qty), name: i.name, unit: i.qty > 1 ? `@ ${num(i.unitPrice)}` : undefined, note: given(i.note) ? `${t("note_label")}: ${i.note}` : undefined, amount: num(i.unitPrice * i.qty),
    })),
    sums: o.discount > 0 ? [{ label: t("subtotal"), amount: num(o.subtotal) }, { label: t("discount"), detail: given(o.discountReason), amount: num(-o.discount) }] : [],
    total: { label: upper("total"), amount: formatTzs(o.total) }, vat: rate > 0 ? { label: t("receipt_vat", rate), amount: num(o.vat) } : undefined,
    payments: [
      ...o.payments.map((p) => ({ label: methodName(b, p.method, (x) => t(`method_${x}`)), detail: given(p.reference) ? t("receipt_ref", p.reference!) : undefined, amount: num(p.amount) })),
      ...(changeOf(o) ? [{ label: t("receipt_change"), amount: num(changeOf(o)) }] : []),
    ],
    due: !paid && balanceOf(o) ? { label: t("receipt_balance"), amount: formatTzs(balanceOf(o)) } : undefined,
    paid: paid ? upper("receipt_paid") : undefined, footer: given(b.receiptFooter)?.split(/\r?\n/) ?? [], notice: t("receipt_not_fiscal"),
  };
}

/** Breaks at spaces where possible; the next lines keep the indent of the first. */
const wrap = (text: string, width = WIDTH) => text.split("\n").flatMap((one) => {
  const indent = /^ */.exec(one)![0].slice(0, width >> 1), out: string[] = [];
  let rest = one.trimEnd();
  while (rest.length > width) {
    const space = rest.lastIndexOf(" ", width), cut = space > indent.length ? space : width;
    out.push(rest.slice(0, cut).trimEnd()); rest = indent + rest.slice(cut).trimStart();
  }
  return [...out, rest];
});

/** The receipt as plain text, 32 characters wide, to share. Line for line what the Android app shares and prints on 58 mm. */
export function receiptText(r: ReceiptModel): string {
  const q = Math.max(...[r.head, ...r.items].map((i) => i.qty.length)), a = Math.max(...[r.head, ...r.items].map((i) => i.amount.length)), indent = " ".repeat(q + 1);
  const item = (qty: string, name: string, amount: string) => wrap(name, WIDTH - q - a - 2).map((l, i) => (i ? indent + l : qty.padEnd(q + 1) + l.padEnd(WIDTH - q - 1 - a) + amount.padStart(a)));
  const pair = (left = "", right = "") => (left && right && left.length + right.length + 2 <= WIDTH ? [left + right.padStart(WIDTH - left.length)] : [left, right].filter(Boolean).flatMap((x) => wrap(x)));
  const row = ({ label, detail, amount }: ReceiptRow) => {
    const room = WIDTH - amount.length - 1, put = (text: string) => wrap(text, room).map((l, i) => (i ? l : l + amount.padStart(WIDTH - l.length))), all = detail ? `${label} (${detail})` : label;
    return !detail || all.length <= room ? put(all) : [...put(label), ...wrap(`  (${detail})`)];
  };
  const ids = r.ids.join("  ");
  return [
    r.name, ...r.about, ...(ids.length <= WIDTH ? [ids] : r.ids), RULE,
    ...pair(r.title, r.order), ...pair(r.place, r.date), ...r.people, RULE,
    ...item(r.head.qty, r.head.item, r.head.amount),
    ...r.items.flatMap((i) => [...item(i.qty.padStart(Math.ceil(q / 2)), i.name, i.amount), ...[i.unit, i.note].flatMap((x) => (x ? wrap(x, WIDTH - q - 1).map((l) => indent + l) : []))]), RULE,
    ...[...r.sums, r.total, ...(r.vat ? [r.vat] : [])].flatMap(row), RULE,
    ...(r.payments.length || r.due ? [...[...r.payments, ...(r.due ? [r.due] : [])].flatMap(row), RULE] : []),
    ...(r.paid ? [r.paid] : []), ...r.footer, r.notice,
  ].filter(Boolean).flatMap((l) => wrap(l)).join("\n");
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
