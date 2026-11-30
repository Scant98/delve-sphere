// The financial statements. Nothing is stored or typed in: every figure is a sum of posted lines (SPEC §11).
import { z } from "zod";
import { LINE_LABEL, type Line, type PpeRow, type StatementGroup, type Statements, type StatementsResponse } from "../../lib/books.ts";
import { all } from "../db.ts";
import { unprocessable } from "../http.ts";
import { mulDiv } from "../../lib/payroll.ts";
import { DAY, eatDateToMs } from "../time.ts";
import type { BizRow } from "../auth.ts";
import { A, accounts, depCode, isCostClass, natural, type AccountRow } from "./chart.ts";
import { addDays, addMonths, books, date, monthEnd, monthOf, monthStart, movements, q, today, yearStart } from "./ledger.ts";

type Range = { from: string; to: string };
type Sums = Map<string, number>;   // signed (debit positive) by account code
const FIRST = "0000-01-01";
const isMonthEnd = (d: string) => addDays(d, 1).endsWith("-01");
const percent = (n: number, base: number) => (base > 0 ? Math.round((n / base) * 1000) / 10 + 0 : null);   // + 0: never -0
const isProfit = (a: AccountRow) => a.type === "INCOME" || a.type === "EXPENSE";

function group(accs: AccountRow[], s: Sums, line: Line): StatementGroup {
  const rows = accs.filter((a) => a.line === line && s.get(a.code)).map((a) => ({ code: a.code, name: a.name, value: natural(a.type, s.get(a.code)!) }));
  return { line, label: LINE_LABEL[line], rows, total: rows.reduce((t, r) => t + r.value, 0) };
}

/**
 * Per account: `s` = signed movement, `dr` = the part posted as debits (the rest is credits). A reversal nets against the side it undoes,
 * so a reversed purchase is a smaller addition rather than a disposal. `sold` = disposal entries and their reversals.
 */
const postings = (businessId: string, { from, to }: Range) => all<{ code: string; sold: number; s: number; dr: number }>(
  `SELECT l.code, COALESCE(o.source, e.source) = 'disposal' sold, SUM(l.amount) s, SUM(CASE WHEN (e.reversalOf IS NULL) = (l.amount > 0) THEN l.amount ELSE 0 END) dr
   FROM entries e JOIN entry_lines l ON l.entryId = e.id LEFT JOIN entries o ON o.id = e.reversalOf
   WHERE e.businessId = ? AND e.date >= ? AND e.date <= ? GROUP BY l.code, sold`, businessId, from, to);

/** Cost (before VAT) of equipment on supplier bills not yet paid at the end of a day; a part payment pays cost and VAT alike. */
const owedOnEquipment = (businessId: string, asOf: string) => all<{ net: number; amount: number; paid: number }>(
  `SELECT b.amount - b.vat net, b.amount, COALESCE((SELECT SUM(amount) FROM bill_payments p WHERE p.billId = b.id AND p.date <= ?1), 0) paid
   FROM bills b JOIN accounts a ON a.businessId = b.businessId AND a.code = b.code WHERE b.businessId = ?2 AND a.line = 'NON_CURRENT_ASSETS' AND b.date <= ?1`, asOf, businessId)
  .reduce((t, b) => t + mulDiv(b.net, b.amount - b.paid, b.amount), 0);

function build(businessId: string, yearEndMonth: number, accs: AccountRow[], { from, to }: Range): Statements {
  const year = yearStart(to, yearEndMonth);
  const open = movements(businessId, FIRST, addDays(from, -1)), period = movements(businessId, from, to);
  const close = movements(businessId, FIRST, to), thisYear = movements(businessId, year, to), detail = postings(businessId, { from, to });
  const sum = (s: Sums, pick: (a: AccountRow) => boolean) => accs.reduce((t, a) => t + (pick(a) ? s.get(a.code) ?? 0 : 0), 0);
  const on = (line: Line) => (a: AccountRow) => a.line === line;
  const of = (line: Line, s: Sums) => group(accs, s, line);
  const profit = (s: Sums) => 0 - sum(s, isProfit);

  // Income statement
  const revenue = of("REVENUE", period), costOfSales = of("COST_OF_SALES", period), otherIncome = of("OTHER_INCOME", period), tax = of("TAX", period);
  const expenses = (["STAFF_COSTS", "ADMIN_EXPENSES", "FINANCE_COSTS", "DEPRECIATION"] as const).map((l) => of(l, period));
  const grossProfit = revenue.total - costOfSales.total, totalExpenses = expenses.reduce((t, g) => t + g.total, 0);
  const profitBeforeTax = grossProfit + otherIncome.total - totalExpenses, netProfit = profitBeforeTax - tax.total;
  const income = { revenue, costOfSales, grossProfit, otherIncome, expenses, totalExpenses, profitBeforeTax, tax, netProfit };

  // Balance sheet: no year-end entry exists, so earlier years' profit is folded into retained earnings here
  const nonCurrentAssets = of("NON_CURRENT_ASSETS", close), currentLiabilities = of("CURRENT_LIABILITIES", close), nonCurrentLiabilities = of("NON_CURRENT_LIABILITIES", close);
  const currentAssets = (["INVENTORY", "RECEIVABLES", "CURRENT_ASSETS", "CASH"] as const).map((l) => of(l, close));
  const totalCurrentAssets = currentAssets.reduce((t, g) => t + g.total, 0), totalAssets = nonCurrentAssets.total + totalCurrentAssets;
  const totalLiabilities = currentLiabilities.total + nonCurrentLiabilities.total;
  const capital = of("EQUITY_CAPITAL", close), drawings = of("EQUITY_DRAWINGS", close);
  const profitThisYear = profit(thisYear), profitEarlier = profit(close) - profitThisYear;
  const retainedEarlier = of("EQUITY_RETAINED", close).total + profitEarlier;
  const totalEquity = capital.total + retainedEarlier + profitThisYear + drawings.total;
  const balance = {
    asOf: to, nonCurrentAssets, currentAssets, totalCurrentAssets, totalAssets, currentLiabilities, nonCurrentLiabilities, totalLiabilities,
    capital, retainedEarlier, profitThisYear, drawings, totalEquity, difference: totalAssets - totalLiabilities - totalEquity,
  };

  // Cash flow, indirect: a credit on any account that is not cash is cash coming in. `flow` is that effect.
  const flow = (pick: (a: AccountRow) => boolean) => 0 - sum(period, pick);
  const byCode = new Map(accs.map((a) => [a.code, a]));
  const soldFlow = (pick: (a: AccountRow) => boolean) => 0 - detail.reduce((t, d) => t + (d.sold && pick(byCode.get(d.code)!) ? d.s : 0), 0);
  const depreciation = expenses[3].total, disposalGain = soldFlow((a) => a.code === A.DISPOSAL_GAIN);
  const stockChange = flow(on("INVENTORY")), receivablesChange = flow((a) => a.line === "RECEIVABLES" || a.line === "CURRENT_ASSETS");
  const unpaid = owedOnEquipment(businessId, addDays(from, -1)) - owedOnEquipment(businessId, to);   // bought on credit: cash only when its bill is paid
  const payablesChange = flow((a) => a.line === "CURRENT_LIABILITIES" && a.code !== A.LOAN_CURRENT && a.code !== A.TAX_OWED) + unpaid;
  const taxPaid = flow((a) => a.line === "TAX" || a.code === A.TAX_OWED);
  const operating = profitBeforeTax + depreciation - disposalGain + stockChange + receivablesChange + payablesChange + taxPaid;
  // Equipment at book value, without the depreciation charge (already added back above). What left in a disposal, plus its gain, is the proceeds.
  const equipment = (a: AccountRow) => a.line === "NON_CURRENT_ASSETS" || a.line === "DEPRECIATION";
  const assetsBought = flow(equipment) - soldFlow(equipment) - unpaid, assetsSold = soldFlow(equipment) + disposalGain, investing = assetsBought + assetsSold;
  const broughtForward = flow(on("EQUITY_RETAINED")), putIn = flow(on("EQUITY_CAPITAL")), takenOut = flow(on("EQUITY_DRAWINGS"));
  const loans = flow((a) => a.line === "NON_CURRENT_LIABILITIES" || a.code === A.LOAN_CURRENT), financing = putIn + broughtForward + takenOut + loans;
  const net = operating + investing + financing, cashOpening = sum(open, on("CASH")), cashClosing = sum(close, on("CASH"));
  const cash = {
    profitBeforeTax, depreciation, disposalGain, stockChange, receivablesChange, payablesChange, taxPaid, operating, assetsBought, assetsSold, investing,
    capital: putIn + broughtForward, drawings: takenOut, loans, financing, net, opening: cashOpening, closing: cashClosing, difference: cashOpening + net - cashClosing,
  };

  // Changes in equity
  const equityOpening = 0 - sum(open, (a) => a.type === "EQUITY" || isProfit(a));
  const equity = {
    opening: equityOpening, capital: putIn, broughtForward, profit: netProfit, drawings: takenOut, closing: totalEquity,
    difference: equityOpening + putIn + broughtForward + netProfit + takenOut - totalEquity,
  };

  // Trial balance: income and costs for this financial year only
  const trialRows = accs.map((a) => ({ a, s: ((isProfit(a) ? thisYear : close).get(a.code) ?? 0) - (a.code === A.RETAINED ? profitEarlier : 0) })).filter((r) => r.s !== 0)
    .map(({ a, s }) => ({ code: a.code, name: a.name, debit: Math.max(s, 0), credit: Math.max(-s, 0) }));
  const trial = { rows: trialRows, debit: trialRows.reduce((t, r) => t + r.debit, 0), credit: trialRows.reduce((t, r) => t + r.credit, 0) };

  // Property and equipment, by class
  const sides = (code: string) => detail.reduce((t, d) => (d.code === code ? { dr: t.dr + d.dr, cr: t.cr + d.dr - d.s } : t), { dr: 0, cr: 0 });
  const ppeRows: PpeRow[] = accs.filter(isCostClass).map((a) => {
    const dep = depCode(a.code), cost = sides(a.code), wear = sides(dep), at = (s: Sums, code: string) => s.get(code) ?? 0;
    return {
      code: a.code, name: a.name.replace(/,\s*at cost$/i, ""), costOpening: at(open, a.code), additions: cost.dr, disposals: cost.cr, costClosing: at(close, a.code),
      depOpening: 0 - at(open, dep), charge: wear.cr, depRemoved: wear.dr, depClosing: 0 - at(close, dep), netBookValue: at(close, a.code) + at(close, dep),
    };
  }).filter((r) => Object.values(r).some((v) => typeof v === "number" && v !== 0));
  const total = { costOpening: 0, additions: 0, disposals: 0, costClosing: 0, depOpening: 0, charge: 0, depRemoved: 0, depClosing: 0, netBookValue: 0 };
  for (const r of ppeRows) for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += r[k];

  return {
    from, to, income, balance, cash, equity, trial, ppe: { rows: ppeRows, total },
    ratios: {
      grossMargin: percent(grossProfit, revenue.total), netMargin: percent(netProfit, revenue.total), staffToRevenue: percent(expenses[0].total, revenue.total),
      currentRatio: currentLiabilities.total > 0 ? Math.round((totalCurrentAssets / currentLiabilities.total) * 100) / 100 + 0 : null,
    },
  };
}

/** The same date a year earlier; a month's last day stays the month's last day. */
function yearBefore(d: string) {
  const m = addMonths(monthOf(d), -12), end = monthEnd(m), same = `${m}${d.slice(7)}`;
  return isMonthEnd(d) || same > end ? end : same;
}
function previous({ from, to }: Range): Range {
  const end = addDays(from, -1);
  if (from.endsWith("-01") && isMonthEnd(to)) {
    const index = (d: string) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
    return { from: monthStart(addMonths(monthOf(from), index(from) - index(to) - 1)), to: end };
  }
  return { from: addDays(end, -(eatDateToMs(to) - eatDateToMs(from)) / DAY), to: end };
}

export function statements(biz: BizRow, p: URLSearchParams, now = Date.now()): StatementsResponse {
  const { booksFrom, yearEndMonth } = books(biz);
  const to = q(p, "to", date) ?? today(now), from = q(p, "from", date) ?? monthStart(monthOf(to));
  const compare = q(p, "compare", z.enum(["none", "previous", "year"])) ?? "none";
  if (to < from) throw unprocessable("'to' must not be before 'from'");
  if (to >= `${String(Number(from.slice(0, 4)) + 10).padStart(4, "0")}${from.slice(4)}`) throw unprocessable("range is limited to 10 years");
  if (to < booksFrom) throw unprocessable(`The books start on ${booksFrom}`);
  // The opening entry is dated the day before the books start: it is always an opening balance, never a movement.
  const clamp = (r: Range): Range => ({ from: r.from < booksFrom ? booksFrom : r.from, to: r.to });
  const range = clamp({ from, to }), accs = accounts(biz.id);
  const other = compare === "none" ? null : compare === "previous" ? previous(range) : { from: yearBefore(range.from), to: yearBefore(range.to) };
  const prior = other && other.to >= booksFrom ? clamp(other) : null;
  return {
    range, ...(prior ? { compare: prior } : {}), current: build(biz.id, yearEndMonth, accs, range),
    ...(prior ? { prior: build(biz.id, yearEndMonth, accs, prior) } : {}),
  };
}
