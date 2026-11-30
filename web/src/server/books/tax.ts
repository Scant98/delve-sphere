// VAT returns and income tax. Call write functions inside tx().
import { z } from "zod";
import type { TaxView } from "../../lib/books.ts";
import { STATUTORY, mulDiv } from "../../lib/payroll.ts";
import { all, get, run } from "../db.ts";
import { conflict, id, unprocessable } from "../http.ts";
import type { BizRow, StaffRow } from "../auth.ts";
import { A, accounts } from "./chart.ts";
import { MAX_MONEY, addMonths, balanceOf, books, closedThrough, date, isClosed, month, monthEnd, monthOf, monthStart, movements, postEntry, replay, today, yearStart } from "./ledger.ts";
import { bookMonth } from "./people.ts";

// ---------- VAT ----------
const returnFor = (biz: BizRow, m: string) => get<{ entryId: string }>("SELECT entryId FROM vat_returns WHERE businessId = ? AND month = ?", biz.id, m);
/** VAT charged and paid in a month: 2140/2145 without the returns that clear them, or the opening balance. */
export function vatMovement(biz: BizRow, m: string) {
  const by = new Map(all<{ code: string; s: number }>(
    `SELECT l.code, SUM(l.amount) s FROM entries e JOIN entry_lines l ON l.entryId = e.id
     WHERE e.businessId = ? AND e.date >= ? AND e.date <= ? AND l.code IN (?, ?) AND e.source NOT IN ('vat', 'opening')
       AND NOT EXISTS (SELECT 1 FROM entries o WHERE o.id = e.reversalOf AND o.source = 'vat') GROUP BY l.code`, biz.id, monthStart(m), monthEnd(m), A.VAT_OUT, A.VAT_IN).map((r) => [r.code, r.s]));
  return { outputVat: 0 - (by.get(A.VAT_OUT) ?? 0), inputVat: by.get(A.VAT_IN) ?? 0 };
}
/** A return clears everything held, so once a later month is declared, a month without one has nothing left to declare. */
const laterReturn = (biz: BizRow, m: string) => !!get("SELECT 1 FROM vat_returns WHERE businessId = ? AND month > ?", biz.id, m);
export const vatDeclared = (biz: BizRow, m: string) => !!returnFor(biz, m) || laterReturn(biz, m);
/** Signed 2140 / 2145 at the month's end: what a return for the month moves to 2147. */
export function vatHeld(biz: BizRow, m: string) {
  const h = { out: balanceOf(biz.id, A.VAT_OUT, monthEnd(m)), in: balanceOf(biz.id, A.VAT_IN, monthEnd(m)) };
  return { ...h, any: h.out !== 0 || h.in !== 0 };
}
/** The first earlier open month with VAT that has not been declared (a closed one can no longer be posted to; the next return carries it). */
function earlierUndeclared(biz: BizRow, m: string): string | undefined {
  const c = closedThrough(biz.id);
  let x = monthOf(books(biz).booksFrom);
  if (c && c >= x) x = addMonths(c, 1);
  for (; x < m; x = addMonths(x, 1)) if (!returnFor(biz, x) && !laterReturn(biz, x) && vatHeld(biz, x).any) return x;
}

export const vatBody = z.object({ id, month });
/** The return clears everything held in 2140 / 2145 at the month's end, so late postings to a declared month are carried into the next. */
export function declareVat(biz: BizRow, staff: StaffRow, b: z.infer<typeof vatBody>, now = Date.now()) {
  const ex = replay(biz, b.id, "vat");
  if (ex) return { entry: ex, created: false };
  const m = bookMonth(biz, b.month, now), end = monthEnd(m);
  if (end >= today(now)) throw unprocessable(`${m} has not ended yet`);
  if (returnFor(biz, m)) throw conflict("already_declared", `VAT for ${m} has already been declared`);
  if (laterReturn(biz, m)) throw conflict("already_declared", `A later return has already taken in ${m}; anything new goes in the next one`);
  const earlier = earlierUndeclared(biz, m);
  if (earlier) throw conflict("earlier_month_due", `Declare VAT for ${earlier} first`);
  const h = vatHeld(biz, m);
  if (!h.any) throw conflict("nothing_due", `There is no VAT to declare for ${m}`);
  const entry = postEntry(biz, staff, {
    id: b.id, date: end, memo: `VAT return ${m}`, source: "vat",
    lines: [{ code: A.VAT_OUT, amount: -h.out }, { code: A.VAT_IN, amount: -h.in }, { code: A.VAT_OWED, amount: h.out + h.in }],
  }, now);
  run("INSERT INTO vat_returns (businessId, month, outputVat, inputVat, entryId) VALUES (?,?,?,?,?)", biz.id, m, -h.out, h.in, entry.id);
  return { entry, created: true };
}

// ---------- income tax ----------
export const incomeTaxBody = z.object({ id, date, amount: z.number().int().min(-MAX_MONEY).max(MAX_MONEY).refine((n) => n !== 0, "must not be zero") });
export function provideTax(biz: BizRow, staff: StaffRow, b: z.infer<typeof incomeTaxBody>, now = Date.now()) {
  const ex = replay(biz, b.id, "tax");
  if (ex) return { entry: ex, created: false };
  return {
    entry: postEntry(biz, staff, {
      id: b.id, date: b.date, memo: b.amount > 0 ? "Income tax provision" : "Income tax provision reduced", source: "tax",
      lines: [{ code: A.INCOME_TAX, amount: b.amount }, { code: A.TAX_OWED, amount: -b.amount }],
    }, now), created: true,
  };
}

export function tax(biz: BizRow, wanted?: string, now = Date.now()): TaxView {
  const b = books(biz), m = bookMonth(biz, wanted, now), t = today(now), end = monthEnd(m), to = end < t ? end : t;
  const accts = accounts(biz.id);
  const revenue = (from: string, until: string) => { const mv = movements(biz.id, from, until); return accts.reduce((s, a) => s - (a.line === "REVENUE" ? mv.get(a.code) ?? 0 : 0), 0); };
  const v = vatMovement(biz, m), ret = returnFor(biz, m), h = vatHeld(biz, m);
  const from = yearStart(end, b.yearEndMonth), mv = movements(biz.id, from, to);
  const profitBeforeTax = accts.reduce((s, a) => s - ((a.type === "INCOME" || a.type === "EXPENSE") && a.line !== "TAX" ? mv.get(a.code) ?? 0 : 0), 0);
  const estimate = profitBeforeTax > 0 ? mulDiv(profitBeforeTax, b.incomeTaxPercent, 100) : 0, provided = mv.get(A.INCOME_TAX) ?? 0;
  const paid = get<{ s: number }>(
    `SELECT COALESCE(SUM(l.amount), 0) s FROM entries e JOIN entry_lines l ON l.entryId = e.id WHERE e.businessId = ? AND e.date >= ? AND e.date <= ? AND l.code = ? AND e.source <> 'opening'
       AND EXISTS (SELECT 1 FROM entry_lines c JOIN accounts a ON a.businessId = c.businessId AND a.code = c.code WHERE c.entryId = e.id AND a.line = 'CASH')`, biz.id, from, to, A.TAX_OWED)!.s;
  const vrn = get<{ vrn: string | null }>("SELECT vrn FROM businesses WHERE id = ?", biz.id)!.vrn;
  return {
    month: m,
    vat: {
      rate: b.vatRatePercent, ...(vrn ? { vrn } : {}), salesNet: revenue(monthStart(m), end), ...v, due: v.outputVat - v.inputVat, toDeclare: ret || laterReturn(biz, m) ? 0 : 0 - h.out - h.in, declared: !!ret, ...(ret ? { declaredEntryId: ret.entryId } : {}),
      canDeclare: end < t && !ret && !laterReturn(biz, m) && !isClosed(biz.id, end) && h.any && !earlierUndeclared(biz, m), owed: 0 - balanceOf(biz.id, A.VAT_OWED),
    },
    turnover12m: revenue(monthStart(addMonths(m, -11)), end), vatThreshold: STATUTORY.vatThreshold,
    income: { from, to, ratePercent: b.incomeTaxPercent, profitBeforeTax, estimate, provided, toProvide: estimate - provided, paid, owed: 0 - balanceOf(biz.id, A.TAX_OWED) },
  };
}
