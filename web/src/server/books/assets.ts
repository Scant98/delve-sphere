// Fixed asset register and depreciation. Call write functions inside tx().
import { z } from "zod";
import type { Asset, AssetsView } from "../../lib/books.ts";
import { all, get, run } from "../db.ts";
import { conflict, id, notFound, text, unprocessable } from "../http.ts";
import type { BizRow, StaffRow } from "../auth.ts";
import { A, account, accounts, depCode, isCostClass, moneyAccount } from "./chart.ts";
import { MAX_MONEY, addMonths, amount, balanceOf, books, closedThrough, date, month, monthOf, owned, postEntry, replay, postingDate, today } from "./ledger.ts";
import { bookMonth } from "./people.ts";

interface AssetRow {
  id: string; name: string; code: string; cost: number; residual: number; boughtOn: string; months: number; openingDepreciation: number;
  entryId: string | null; disposedOn: string | null; proceeds: number | null; disposalEntryId: string | null; charged: number;
}
const SEL = "SELECT a.*, (SELECT COALESCE(SUM(amount), 0) FROM depreciations WHERE assetId = a.id) charged FROM assets a WHERE a.businessId = ?";
const assetRows = (biz: BizRow) => all<AssetRow>(`${SEL} ORDER BY a.boughtOn DESC, a.name, a.id`, biz.id);
function assetRow(biz: BizRow, assetId: string): AssetRow {
  const a = get<AssetRow>(`${SEL} AND a.id = ?`, biz.id, assetId);
  if (!a) throw notFound("Asset");
  return a;
}
/** Straight line, rounded up, so the last month takes what is left. */
const monthly = (a: { cost: number; residual: number; months: number }) => Math.ceil((a.cost - a.residual) / a.months);
const written = (a: AssetRow) => a.openingDepreciation + a.charged;
function toAsset(a: AssetRow, className: string): Asset {
  return {
    id: a.id, name: a.name, code: a.code, className, cost: a.cost, residual: a.residual, boughtOn: a.boughtOn, months: a.months, openingDepreciation: a.openingDepreciation,
    depreciation: written(a), netBookValue: a.disposedOn ? 0 : a.cost - written(a), monthlyCharge: monthly(a),
    ...(a.disposedOn ? { disposedOn: a.disposedOn, proceeds: a.proceeds ?? 0 } : {}), ...(a.entryId ? { entryId: a.entryId } : {}), ...(a.disposalEntryId ? { disposalEntryId: a.disposalEntryId } : {}),
  };
}
export const asset = (biz: BizRow, assetId: string): Asset => { const a = assetRow(biz, assetId); return toAsset(a, account(biz.id, a.code)!.name); };

// ---------- depreciation ----------
const chargedIn = (biz: BizRow, m: string) =>
  new Map(all<{ assetId: string; amount: number }>("SELECT d.assetId, d.amount FROM depreciations d JOIN assets a ON a.id = d.assetId WHERE a.businessId = ? AND d.month = ?", biz.id, m).map((r) => [r.assetId, r.amount]));
/** What a month still has to charge. A closed month has nothing due (it can no longer be posted to), nor has a disposed asset. */
export function depreciationDue(biz: BizRow, m: string, rows = assetRows(biz)) {
  const c = closedThrough(biz.id);
  if (c && m <= c) return [];
  const done = chargedIn(biz, m);
  return rows.filter((a) => !a.disposedOn && monthOf(a.boughtOn) <= m && !done.has(a.id))
    .map((a) => ({ assetId: a.id, name: a.name, code: a.code, amount: Math.min(monthly(a), a.cost - a.residual - written(a)) })).filter((d) => d.amount > 0);
}
/** Refuse while an open month before `m` still has a charge due for any of `rows`. */
function earlierCharged(biz: BizRow, m: string, rows: AssetRow[]) {
  const c = closedThrough(biz.id);
  let x = monthOf(books(biz).booksFrom);
  if (c && c >= x) x = addMonths(c, 1);
  for (; x < m; x = addMonths(x, 1))
    if (depreciationDue(biz, x, rows).length) throw conflict("earlier_month_due", `Charge depreciation for ${x} first`);
}

export const depreciationBody = z.object({ id, month });
export function chargeDepreciation(biz: BizRow, staff: StaffRow, b: z.infer<typeof depreciationBody>, now = Date.now()) {
  const ex = replay(biz, b.id, "depreciation");
  if (ex) return { entry: ex, created: false };
  const m = bookMonth(biz, b.month, now), rows = assetRows(biz), c = closedThrough(biz.id);
  if (c && m <= c) throw conflict("month_closed", `${m} is closed`);
  earlierCharged(biz, m, rows);
  const due = depreciationDue(biz, m, rows);
  if (!due.length) throw conflict("nothing_due", `No depreciation is due for ${m}`);
  const byClass = new Map<string, number>();
  for (const d of due) byClass.set(d.code, (byClass.get(d.code) ?? 0) + d.amount);
  const entry = postEntry(biz, staff, {
    id: b.id, date: postingDate(m, now), memo: `Depreciation ${m}`, source: "depreciation",
    lines: [...due.map((d) => ({ code: A.DEPRECIATION, amount: d.amount, note: d.name })), ...[...byClass].sort().map(([code, n]) => ({ code: depCode(code), amount: -n }))],
  }, now);
  for (const d of due) run("INSERT INTO depreciations (assetId, month, amount, entryId) VALUES (?,?,?,?)", d.assetId, m, d.amount, entry.id);
  return { entry, created: true };
}

// ---------- register ----------
export const assetBody = z.object({
  id, name: text(80), code: z.string().max(10), cost: amount, residual: z.number().int().min(0).max(MAX_MONEY).default(0), boughtOn: date,
  months: z.number().int().min(1).max(1200), openingDepreciation: z.number().int().min(0).max(MAX_MONEY).default(0), account: z.string().max(10).nullish(),
});
/** With an account the purchase is posted; without one it is already in the books (opening balances, or a bill). */
export function addAsset(biz: BizRow, staff: StaffRow, b: z.infer<typeof assetBody>, now = Date.now()) {
  const { booksFrom } = books(biz);
  if (owned("assets", b.id, biz)) return { view: asset(biz, b.id), created: false };
  const cls = account(biz.id, b.code);
  if (!isCostClass(cls) || !cls.active) throw unprocessable("Choose a property or equipment account");
  if (b.residual >= b.cost) throw unprocessable("What it will be worth at the end must be less than its cost");
  if (b.openingDepreciation > b.cost - b.residual) throw unprocessable("Depreciation so far is more than can be written off");
  if (b.boughtOn > today(now)) throw unprocessable(`${b.boughtOn} has not happened yet`);
  if (b.openingDepreciation && (b.account || b.boughtOn >= booksFrom)) throw unprocessable("Only something bought before the books start has depreciation already");
  if (b.account) {
    moneyAccount(biz.id, b.account);
    postEntry(biz, staff, { id: b.id, date: b.boughtOn, memo: `Bought ${b.name}`, source: "asset", lines: [{ code: b.code, amount: b.cost }, { code: b.account, amount: -b.cost }] }, now);
  }
  run("INSERT INTO assets (id, businessId, name, code, cost, residual, boughtOn, months, openingDepreciation, entryId) VALUES (?,?,?,?,?,?,?,?,?,?)",
    b.id, biz.id, b.name, b.code, b.cost, b.residual, b.boughtOn, b.months, b.openingDepreciation, b.account ? b.id : null);
  return { view: asset(biz, b.id), created: true };
}
/** Take an unposted registration off again (a posted purchase is reversed in the journal instead). */
export function deleteAsset(biz: BizRow, assetId: string) {
  const a = assetRow(biz, assetId);
  if (a.entryId || a.disposedOn || a.charged) throw conflict("not_reversible", "This asset has entries behind it; reverse those in the journal");
  run("DELETE FROM assets WHERE id = ? AND businessId = ?", a.id, biz.id);
}

export const disposeBody = z.object({ id, date, proceeds: z.number().int().min(0).max(MAX_MONEY), account: z.string().max(10).nullish() });
export function disposeAsset(biz: BizRow, staff: StaffRow, assetId: string, b: z.infer<typeof disposeBody>, now = Date.now()) {
  books(biz);
  const a = assetRow(biz, assetId);
  if (replay(biz, b.id, "disposal") && a.disposalEntryId !== b.id) throw conflict("id_conflict", "Entry id already in use");
  if (a.disposalEntryId === b.id) return { view: asset(biz, assetId), created: false };
  if (a.disposedOn) throw conflict("already_disposed", `${a.name} was disposed of on ${a.disposedOn}`);
  if (b.date < a.boughtOn) throw unprocessable("It cannot go before it was bought");
  if (b.date > today(now)) throw unprocessable(`${b.date} has not happened yet`);
  const m = monthOf(b.date);
  if (get("SELECT 1 FROM depreciations WHERE assetId = ? AND month >= ?", a.id, m)) throw conflict("depreciation_after", `Depreciation has been charged for ${m} or later; reverse it first`);
  earlierCharged(biz, m, [a]);
  if (b.proceeds) moneyAccount(biz.id, b.account ?? "");
  postEntry(biz, staff, {
    id: b.id, date: b.date, memo: b.proceeds ? `Sold ${a.name}` : `Wrote off ${a.name}`, source: "disposal",
    lines: [
      ...(b.proceeds ? [{ code: b.account!, amount: b.proceeds }] : []), { code: depCode(a.code), amount: written(a) }, { code: a.code, amount: -a.cost },
      { code: A.DISPOSAL_GAIN, amount: a.cost - written(a) - b.proceeds },
    ],
  }, now);
  run("UPDATE assets SET disposedOn = ?, proceeds = ?, disposalEntryId = ? WHERE id = ? AND businessId = ?", b.date, b.proceeds, b.id, a.id, biz.id);
  return { view: asset(biz, a.id), created: true };
}

/** Register (assets still held) and the ledger accounts behind it. */
export function assetTotals(biz: BizRow, rows = assetRows(biz)) {
  const held = rows.filter((a) => !a.disposedOn), ppe = accounts(biz.id).filter((a) => a.line === "NON_CURRENT_ASSETS");
  const sum = (contra: number) => ppe.filter((a) => a.contra === contra).reduce((t, a) => t + balanceOf(biz.id, a.code), 0);
  const of = (cost: number, depreciation: number) => ({ cost, depreciation, netBookValue: cost - depreciation });
  return { register: of(held.reduce((t, a) => t + a.cost, 0), held.reduce((t, a) => t + written(a), 0)), ledger: of(sum(0), 0 - sum(1)) };
}
export function assets(biz: BizRow, wanted?: string, now = Date.now()): AssetsView {
  const m = bookMonth(biz, wanted, now), rows = assetRows(biz), accts = accounts(biz.id);
  const name = new Map(accts.map((a) => [a.code, a.name]));
  const due = depreciationDue(biz, m, rows).map(({ assetId, name, amount }) => ({ assetId, name, amount }));
  return {
    assets: rows.map((a) => toAsset(a, name.get(a.code) ?? a.code)), classes: accts.filter((a) => isCostClass(a) && a.active).map(({ code, name }) => ({ code, name })),
    ...assetTotals(biz, rows), month: m, due, dueTotal: due.reduce((t, d) => t + d.amount, 0), charged: [...chargedIn(biz, m).values()].reduce((t, n) => t + n, 0),
  };
}
