// Stock quantities. Periodic system: only a count touches the ledger (1100 against 5090). Call write functions inside tx().
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { StockCount, StockItem, StockMove, StockPart, StockView } from "../../lib/books.ts";
import { vatOf } from "../../lib/money.ts";
import { mulDiv } from "../../lib/payroll.ts";
import { all, bool, get, run } from "../db.ts";
import { conflict, id, notFound, optText, text, unprocessable } from "../http.ts";
import { DAY, eatDate, eatDateToMs } from "../time.ts";
import type { BizRow, StaffRow } from "../auth.ts";
import { A } from "./chart.ts";
import { MAX_MONEY, balanceOf, books, date, isClosed, monthOf, owned, postEntry, q, today } from "./ledger.ts";

const MAX_COST = 1_000_000_000;
const qty = z.number().int().min(1).max(1_000_000_000);          // thousandths
const cost = z.number().int().min(0).max(MAX_COST);
export const stockParts = z.array(z.object({ itemId: id, qty, amount: z.number().int().min(0).max(MAX_MONEY) })).max(100).default([]);

/** The ledger's date rules, for register rows that post nothing. */
export function checkDay(biz: BizRow, d: string, now: number) {
  const b = books(biz);
  if (d > today(now)) throw unprocessable(`${d} has not happened yet`);
  if (d < b.booksFrom) throw unprocessable(`The books start on ${b.booksFrom}`);
  if (isClosed(biz.id, d)) throw conflict("month_closed", `${monthOf(d)} is closed`);
}

// ---------- quantities ----------
interface ItemRow { id: string; name: string; unit: string; cost: number; reorder: number | null; productId: string | null; perSale: number; salesFrom: number; active: number }
const items = (businessId: string) => all<ItemRow>("SELECT * FROM stock_items WHERE businessId = ? ORDER BY name COLLATE NOCASE", businessId);
function activeItem(biz: BizRow, itemId: string): ItemRow {
  const i = get<ItemRow>("SELECT * FROM stock_items WHERE id = ? AND businessId = ?", itemId, biz.id);
  if (!i) throw notFound("Stock item");
  if (!i.active) throw unprocessable(`${i.name} is no longer in use`);
  return i;
}
/** Units of each linked item's product on paid orders since `salesFrom` (closed before `until`), by item and EAT day. Earlier ones are frozen as 'sold' moves. */
function sold(businessId: string, until: number, rows: ItemRow[]) {
  const linked = new Map(rows.filter((i) => i.productId).map((i) => [i.productId!, i]));
  if (!linked.size) return [];
  const from = Math.min(...[...linked.values()].map((i) => i.salesFrom));
  return all<{ productId: string; closedAt: number; n: number }>(
    `SELECT i.productId, o.closedAt, i.qty n FROM orders o CROSS JOIN order_items i ON i.orderId = o.id
     WHERE o.businessId = ? AND o.closedAt >= ? AND o.closedAt < ? AND o.status = 'paid' AND i.voided = 0 AND i.productId IN (SELECT value FROM json_each(?))`, businessId, from, until, JSON.stringify([...linked.keys()]))
    .map((r) => ({ item: linked.get(r.productId)!, closedAt: r.closedAt, n: r.n })).filter((r) => r.closedAt >= r.item.salesFrom);
}
/** Quantity of each of `rows` at the end of `asOf`: moves less what linked sales used. */
function levels(businessId: string, rows: ItemRow[], asOf = "9999-12-31") {
  const out = new Map(rows.map((i) => [i.id, 0]));
  const add = (itemId: string, n: number) => { const v = out.get(itemId); if (v !== undefined) out.set(itemId, v + n); };
  const moved = rows.length === 1
    ? all<{ itemId: string; s: number }>("SELECT itemId, SUM(qty) s FROM stock_moves WHERE itemId = ? AND date <= ? GROUP BY itemId", rows[0].id, asOf)
    : all<{ itemId: string; s: number }>("SELECT itemId, SUM(qty) s FROM stock_moves WHERE businessId = ? AND date <= ? GROUP BY itemId", businessId, asOf);
  for (const m of moved) add(m.itemId, m.s);
  for (const s of sold(businessId, eatDateToMs(asOf) + DAY, rows)) add(s.item.id, -s.n * s.item.perSale);
  return out;
}
/** Write sales so far as one 'sold' move per item and day, and start counting from `until`: history then no longer depends on the link, and later sums stay small. */
function freeze(biz: BizRow, staff: StaffRow, rows: ItemRow[], until: number, now: number) {
  const byDay = new Map<string, { item: ItemRow; day: string; n: number }>();
  for (const s of sold(biz.id, until, rows)) {
    const day = eatDate(s.closedAt), key = `${s.item.id} ${day}`, d = byDay.get(key) ?? { item: s.item, day, n: 0 };
    d.n += s.n; byDay.set(key, d);
  }
  for (const d of byDay.values()) insertMove(biz, staff, { id: randomUUID(), itemId: d.item.id, date: d.day, kind: "sold", qty: -d.n * d.item.perSale }, now);
  for (const i of rows) if (i.productId && i.salesFrom < until) run("UPDATE stock_items SET salesFrom = ? WHERE id = ?", until, i.id);
}
/** Average cost at the end of a day: what it was before the first receipt entered that is dated later. */
function costAsOf(i: ItemRow, asOf: string) {
  return get<{ c: number | null }>("SELECT prevCost c FROM stock_moves WHERE itemId = ? AND kind = 'receive' AND date > ? ORDER BY rowid LIMIT 1", i.id, asOf)?.c ?? i.cost;
}
const lastCount = (biz: BizRow) => get<{ d: string | null }>("SELECT MAX(date) d FROM stock_counts WHERE businessId = ?", biz.id)!.d;
/** A count settles everything up to it: goods can no longer be dated before the last one. */
function notBeforeCount(biz: BizRow, day: string) {
  const d = lastCount(biz);
  if (d && day < d) throw conflict("counted", `Stock was counted on ${d}, which already includes what came before. Date it ${d} or later, or leave the goods off.`);
}
/** Has a count been taken since this move was made? */
export const counted = (biz: BizRow, m: { date: string; createdAt: number }) =>
  !!get("SELECT 1 FROM stock_counts WHERE businessId = ? AND (date > ? OR (date = ? AND createdAt > ?))", biz.id, m.date, m.date, m.createdAt);
const onHand = (biz: BizRow, i: ItemRow, asOf?: string) => levels(biz.id, [i], asOf).get(i.id)!;
const valueOf = (n: number, c: number) => (n > 0 ? mulDiv(n, c, 1000) : 0);
/** Weighted average, rounded half up. */
function average(have: number, c: number, n: number, unit: number) {
  if (have <= 0) return unit;
  const d = BigInt(have) + BigInt(n);
  return Number((BigInt(2) * (BigInt(have) * BigInt(c) + BigInt(n) * BigInt(unit)) + d) / (BigInt(2) * d));
}

// ---------- moves ----------
interface MoveDraft { id: string; itemId: string; date: string; kind: StockMove["kind"]; qty: number; cost?: number; prevCost?: number; note?: string; entryId?: string }
const insertMove = (biz: BizRow, staff: StaffRow, m: MoveDraft, now: number) => run(
  "INSERT INTO stock_moves (id, businessId, itemId, date, kind, qty, cost, prevCost, note, entryId, staffId, createdAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
  m.id, biz.id, m.itemId, m.date, m.kind, m.qty, m.cost ?? null, m.prevCost ?? null, m.note ?? null, m.entryId ?? null, staff.id, now);
function receive(biz: BizRow, staff: StaffRow, i: ItemRow, have: number, m: Omit<MoveDraft, "kind" | "itemId" | "prevCost">, now: number) {
  insertMove(biz, staff, { ...m, itemId: i.id, kind: "receive", prevCost: i.cost }, now);
  if (m.cost !== undefined) run("UPDATE stock_items SET cost = ? WHERE id = ?", average(have, i.cost, m.qty, m.cost), i.id);
}
/** Take a move out again. A receipt gives back the average cost it changed: exactly when it is the latest, otherwise by taking its value out of the average. */
export function removeMove(biz: BizRow, m: MoveRow) {
  run("DELETE FROM stock_moves WHERE id = ?", m.id);
  if (m.kind !== "receive" || m.cost === null) return;
  const i = get<ItemRow>("SELECT * FROM stock_items WHERE id = ?", m.itemId)!;
  const later = get<{ id: string }>("SELECT id FROM stock_moves WHERE itemId = ? AND kind = 'receive' AND cost IS NOT NULL AND rowid > ?", m.itemId, m.n);
  let c = m.prevCost;
  if (later || c === null) {
    const left = BigInt(onHand(biz, i)), value = (left + BigInt(m.qty)) * BigInt(i.cost) - BigInt(m.qty) * BigInt(m.cost);
    c = left > BigInt(0) && value >= BigInt(0) ? Number((BigInt(2) * value + left) / (BigInt(2) * left))
      : get<{ cost: number }>("SELECT cost FROM stock_moves WHERE itemId = ? AND kind = 'receive' AND cost IS NOT NULL ORDER BY rowid DESC LIMIT 1", m.itemId)?.cost ?? i.cost;
    run("UPDATE stock_moves SET prevCost = NULL WHERE itemId = ? AND rowid > ?", m.itemId, m.n);   // those were averages with this receipt in them
  }
  run("UPDATE stock_items SET cost = ? WHERE id = ?", Math.min(c, MAX_COST), i.id);
}
/** Goods that came with a purchase or bill; `rate` is the VAT rate claimed on it (0 = none). The entry must already be posted. */
export function receiveParts(biz: BizRow, staff: StaffRow, entryId: string, day: string, parts: StockPart[], total: number, rate: number, now: number) {
  if (!parts.length) return;
  notBeforeCount(biz, day);
  if (new Set(parts.map((p) => p.itemId)).size !== parts.length) throw unprocessable("A stock item is listed twice");
  if (parts.reduce((t, p) => t + p.amount, 0) > total) throw unprocessable("The goods come to more than the total");
  const rows = parts.map((p) => activeItem(biz, p.itemId)), have = levels(biz.id, rows);
  parts.forEach((p, n) => {
    const unit = mulDiv(p.amount - vatOf(p.amount, rate), 1000, p.qty);
    if (unit > MAX_COST) throw unprocessable(`Check the quantity of ${rows[n].name}`);
    receive(biz, staff, rows[n], have.get(p.itemId)!, { id: randomUUID(), date: day, qty: p.qty, cost: unit, entryId }, now);
  });
}

export const moveBody = z.object({ id, itemId: id, date, kind: z.enum(["receive", "waste", "use"]), qty, cost: cost.optional(), note: optText(200) });
export function postMove(biz: BizRow, staff: StaffRow, b: z.infer<typeof moveBody>, now = Date.now()) {
  if (owned("stock_moves", b.id, biz)) return { move: move(biz, b.id), created: false };
  checkDay(biz, b.date, now);
  notBeforeCount(biz, b.date);
  const i = activeItem(biz, b.itemId);
  if (b.kind === "receive") receive(biz, staff, i, onHand(biz, i), b, now);
  else {
    if (b.cost !== undefined) throw unprocessable("cost is only for goods received");
    const nowHas = onHand(biz, i), have = b.date === today(now) ? nowHas : Math.min(onHand(biz, i, b.date), nowHas);
    if (b.qty > have) throw conflict("not_enough", `Only ${Math.max(have, 0) / 1000} ${i.unit} of ${i.name} on hand`);
    insertMove(biz, staff, { ...b, qty: -b.qty }, now);
  }
  return { move: move(biz, b.id), created: true };
}
/** Only moves typed in by hand; goods on a bill and count adjustments go with their entry. */
export function deleteMove(biz: BizRow, moveId: string) {
  const m = get<MoveRow>("SELECT rowid AS n, * FROM stock_moves WHERE id = ? AND businessId = ?", moveId, biz.id);
  if (!m) throw notFound("Stock move");
  if (m.entryId || !["receive", "waste", "use"].includes(m.kind)) throw conflict("not_reversible", "Reverse the entry this came with instead");
  if (isClosed(biz.id, m.date)) throw conflict("month_closed", `${monthOf(m.date)} is closed`);
  if (counted(biz, m)) throw conflict("counted", "Stock has been counted since, so this is settled; count again if something is wrong");
  if (m.kind === "receive") {
    const i = get<ItemRow>("SELECT * FROM stock_items WHERE id = ?", m.itemId)!;
    if (onHand(biz, i) < m.qty) throw conflict("not_enough", `Some of this ${i.name} has already gone`);
  }
  removeMove(biz, m);
}

// ---------- items ----------
export const itemBody = z.object({
  name: text(80), unit: text(20), cost: cost.optional(), reorder: z.number().int().min(0).max(1_000_000_000).nullish(),
  productId: id.nullish(), perSale: z.number().int().min(1).max(1_000_000).optional(), active: z.boolean().optional(),
});
/** A full replacement: leaving out `productId` or `reorder` clears it; `cost`, `perSale` and `active` keep their value. */
export function putItem(biz: BizRow, staff: StaffRow, itemId: string, b: z.infer<typeof itemBody>, now = Date.now()) {
  books(biz);
  const ex = owned("stock_items", itemId, biz) ? get<ItemRow>("SELECT * FROM stock_items WHERE id = ?", itemId)! : undefined;
  const active = b.active ?? (ex ? bool(ex.active) : true), perSale = b.perSale ?? ex?.perSale ?? 1000;
  const productId = active ? b.productId ?? null : null;          // an item no longer in use must not go on falling with sales
  if (ex && bool(ex.active) && !active && onHand(biz, ex) !== 0) throw conflict("has_stock", `${ex.name} still has stock; count or use it up first`);
  if (productId && productId !== ex?.productId && !get("SELECT 1 FROM products WHERE id = ? AND businessId = ? AND active = 1", productId, biz.id)) throw notFound("Product");
  if (productId && get("SELECT 1 FROM stock_items WHERE businessId = ? AND productId = ? AND active = 1 AND id <> ?", biz.id, productId, itemId))
    throw conflict("product_linked", "That product is already linked to another stock item");
  let salesFrom = ex?.salesFrom ?? now;
  if (ex && (ex.productId !== productId || (ex.productId && ex.perSale !== perSale))) {
    freeze(biz, staff, [ex], now, now);
    salesFrom = now;
  }
  if (ex) run("UPDATE stock_items SET name = ?, unit = ?, cost = ?, reorder = ?, productId = ?, perSale = ?, salesFrom = ?, active = ? WHERE id = ?",
    b.name, b.unit, b.cost ?? ex.cost, b.reorder ?? null, productId, perSale, salesFrom, active ? 1 : 0, itemId);
  else run("INSERT INTO stock_items (id, businessId, name, unit, cost, reorder, productId, perSale, salesFrom, active) VALUES (?,?,?,?,?,?,?,?,?,?)",
    itemId, biz.id, b.name, b.unit, b.cost ?? 0, b.reorder ?? null, productId, perSale, salesFrom, active ? 1 : 0);
  // A cost typed in stands: undoing an earlier receipt must not put back the one before it.
  if (ex && b.cost !== undefined && b.cost !== ex.cost) run("UPDATE stock_moves SET prevCost = NULL WHERE itemId = ?", itemId);
  const row = get<ItemRow>("SELECT * FROM stock_items WHERE id = ?", itemId)!;
  return { view: toItem(row, onHand(biz, row)), created: !ex };
}

// ---------- counts ----------
export const countBody = z.object({ id, date, items: z.array(z.object({ itemId: id, qty: z.number().int().min(0).max(1_000_000_000) })).min(1).max(1000), note: optText(200) });
/** A count's adjustments carry its id, so several counts on one day keep their own. */
const countMove = (countId: string, itemId: string) => `${countId}:${itemId}`;
export function postCount(biz: BizRow, staff: StaffRow, b: z.infer<typeof countBody>, now = Date.now()): { count: StockCount; created: boolean } {
  if (owned("stock_counts", b.id, biz)) {
    const c = counts(biz, "c.id = ?", b.id)[0];
    const delta = (itemId: string) => get<{ qty: number }>("SELECT qty FROM stock_moves WHERE id = ? AND businessId = ?", countMove(b.id, itemId), biz.id)?.qty ?? 0;
    return { count: { ...c, lines: b.items.map((i) => ({ itemId: i.itemId, expected: i.qty - delta(i.itemId), counted: i.qty })) }, created: false };
  }
  checkDay(biz, b.date, now);
  if (new Set(b.items.map((i) => i.itemId)).size !== b.items.length) throw unprocessable("A stock item is listed twice");
  for (const i of b.items) activeItem(biz, i.itemId);
  if (get("SELECT 1 FROM stock_counts WHERE businessId = ? AND date > ?", biz.id, b.date)) throw unprocessable("Stock has been counted on a later day");
  const rows = items(biz.id).filter((i) => i.active), have = levels(biz.id, rows, b.date);
  freeze(biz, staff, rows, Math.min(now, eatDateToMs(b.date) + DAY), now);
  const lines = b.items.map((i) => ({ itemId: i.itemId, expected: have.get(i.itemId)!, counted: i.qty }));
  for (const l of lines) have.set(l.itemId, l.counted);           // items left out keep their book quantity
  const value = rows.reduce((t, i) => t + valueOf(have.get(i.id)!, costAsOf(i, b.date)), 0), diff = value - balanceOf(biz.id, A.STOCK, b.date);
  if (diff) postEntry(biz, staff, { id: b.id, date: b.date, memo: `Stock count${b.note ? `: ${b.note}` : ""}`, source: "stock", lines: [{ code: A.STOCK, amount: diff }, { code: A.STOCK_CHANGE, amount: -diff }] }, now);
  const entryId = diff ? b.id : undefined;
  for (const l of lines) if (l.counted !== l.expected)
    insertMove(biz, staff, { id: countMove(b.id, l.itemId), itemId: l.itemId, date: b.date, kind: "count", qty: l.counted - l.expected, note: b.note, entryId }, now);
  run("INSERT INTO stock_counts (id, businessId, date, value, note, entryId, staffId, createdAt) VALUES (?,?,?,?,?,?,?,?)", b.id, biz.id, b.date, value, b.note ?? null, entryId ?? null, staff.id, now);
  return { count: { ...counts(biz, "c.id = ?", b.id)[0], lines }, created: true };
}

/** A count that changed nothing has no entry to reverse; the latest one can be taken off. */
export function deleteCount(biz: BizRow, countId: string) {
  const c = get<{ entryId: string | null }>("SELECT entryId FROM stock_counts WHERE id = ? AND businessId = ?", countId, biz.id);
  if (!c) throw notFound("Stock count");
  if (c.entryId) throw conflict("not_reversible", "Reverse the entry of this count instead");
  if (get("SELECT 1 FROM stock_counts c JOIN stock_counts x ON x.businessId = c.businessId AND (x.date, x.rowid) > (c.date, c.rowid) WHERE c.id = ?", countId)) throw conflict("not_reversible", "Stock has been counted again since; count it once more instead");
  const day = get<{ date: string }>("SELECT date FROM stock_counts WHERE id = ?", countId)!.date;
  if (isClosed(biz.id, day)) throw conflict("month_closed", `${monthOf(day)} is closed`);
  run("DELETE FROM stock_moves WHERE businessId = ? AND kind = 'count' AND id LIKE ? || ':%'", biz.id, countId);
  run("DELETE FROM stock_counts WHERE id = ?", countId);
}

// ---------- views ----------
const toItem = (i: ItemRow, n: number): StockItem => ({
  id: i.id, name: i.name, unit: i.unit, cost: i.cost, ...(i.reorder !== null ? { reorder: i.reorder } : {}), ...(i.productId ? { productId: i.productId } : {}),
  perSale: i.perSale, active: bool(i.active), onHand: n, value: valueOf(n, i.cost), low: bool(i.active) && i.reorder !== null && n <= i.reorder,
});
export interface MoveRow { n: number; id: string; itemId: string; itemName: string; date: string; kind: StockMove["kind"]; qty: number; cost: number | null; prevCost: number | null; note: string | null; entryId: string | null; createdAt: number }
const moves = (biz: BizRow, where: string, p: string, limit: number): StockMove[] => all<MoveRow>(
  `SELECT m.*, s.name itemName FROM stock_moves m JOIN stock_items s ON s.id = m.itemId WHERE m.businessId = ? AND m.kind <> 'sold' AND ${where} ORDER BY m.date DESC, m.createdAt DESC, m.rowid DESC LIMIT ?`, biz.id, p, limit)
  .map((m) => ({ id: m.id, itemId: m.itemId, itemName: m.itemName, date: m.date, kind: m.kind, qty: m.qty, ...(m.cost !== null ? { cost: m.cost } : {}), ...(m.note ? { note: m.note } : {}), ...(m.entryId ? { entryId: m.entryId } : {}), createdAt: m.createdAt }));
const move = (biz: BizRow, moveId: string) => moves(biz, "m.id = ?", moveId, 1)[0];
interface CountRow { id: string; date: string; value: number; adjustment: number; note: string | null; staffName: string | null; entryId: string | null; createdAt: number }
const counts = (biz: BizRow, where: string, p: string): Omit<StockCount, "lines">[] => all<CountRow>(
  `SELECT c.*, (SELECT name FROM staff WHERE id = c.staffId) staffName, COALESCE((SELECT SUM(amount) FROM entry_lines WHERE entryId = c.entryId AND code = '${A.STOCK}'), 0) adjustment
   FROM stock_counts c WHERE c.businessId = ? AND ${where} ORDER BY c.date DESC, c.rowid DESC LIMIT 50`, biz.id, p)
  .map((c) => ({ id: c.id, date: c.date, value: c.value, adjustment: c.adjustment, ...(c.note ? { note: c.note } : {}), ...(c.staffName ? { staffName: c.staffName } : {}), ...(c.entryId ? { entryId: c.entryId } : {}), createdAt: c.createdAt }));

export function stockView(biz: BizRow, p: URLSearchParams, now = Date.now()): StockView {
  books(biz);
  const asOf = q(p, "asOf", date) ?? eatDate(now), last = lastCount(biz);
  if (last && asOf < last) throw unprocessable(`Stock was counted on ${last}; what it was worth before then is in the list of counts`);
  const rows = items(biz.id), have = levels(biz.id, rows, asOf);
  const list = rows.map((i) => toItem({ ...i, cost: costAsOf(i, asOf) }, have.get(i.id)!));
  return {
    items: list, value: list.reduce((t, i) => t + (i.active ? i.value : 0), 0), ledger: balanceOf(biz.id, A.STOCK, asOf),
    moves: moves(biz, "m.date <= ?", asOf, 100), counts: counts(biz, "c.date <= ?", asOf),
  };
}
