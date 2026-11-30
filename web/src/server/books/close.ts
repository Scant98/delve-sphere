// Month end: the checks, closing and reopening. Call write functions inside tx().
import { z } from "zod";
import type { Check, CloseView } from "../../lib/books.ts";
import { formatTzs } from "../../lib/money.ts";
import { all, get, run } from "../db.ts";
import { conflict } from "../http.ts";
import { DAY, eatDateToMs } from "../time.ts";
import type { BizRow, StaffRow } from "../auth.ts";
import { A, accounts } from "./chart.ts";
import { addDays, addMonths, books, closedThrough, month, monthEnd, monthOf, monthStart, movements, syncSalesDay, today } from "./ledger.ts";
import { bookMonth, payrollState } from "./people.ts";
import { assetTotals, depreciationDue } from "./assets.ts";
import { vatDeclared, vatHeld } from "./tax.ts";

const CAPITAL = 1_000_000;
/** Large by nature every month and never an asset; a warning that always fires is one nobody reads. */
const NEVER_CAPITAL = ["6100", "6110", "6115", "6120", "6170", "6175", "6180", "6195"];
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;
const total = (sql: string, ...p: (string | number)[]) => get<{ s: number | null }>(sql, ...p)!.s ?? 0;

export function checks(biz: BizRow, m: string, now = Date.now()): Check[] {
  const { booksFrom } = books(biz), end = monthEnd(m), start = monthStart(m) < booksFrom ? booksFrom : monthStart(m);
  const a = eatDateToMs(start), z = eatDateToMs(end) + DAY, closed = closedThrough(biz.id), T = formatTzs;
  const out: Check[] = [];
  const check = (key: string, name: string, ok: boolean, good: string, badly: () => string, level: "warn" | "fail" = "warn") =>
    out.push({ key, name, status: ok ? "pass" : level, detail: ok ? good : badly() });
  const mv = movements(biz.id, start, end), atEnd = movements(biz.id, "0000-01-01", end), chart = accounts(biz.id);

  check("ended", "The month has ended", end < today(now), "Every day of the month is over.", () => `The month runs to ${end}. Close it after that.`, "fail");
  const before = addMonths(m, -1);
  check("order", "Earlier months are closed", m <= monthOf(booksFrom) || (!!closed && closed >= before), "Nothing before this month is still open.",
    () => `Close ${closed ? addMonths(closed, 1) : monthOf(booksFrom)} first; months close in order.`, "fail");

  const uneven = all<{ ref: string }>("SELECT e.ref FROM entries e LEFT JOIN entry_lines l ON l.entryId = e.id WHERE e.businessId = ? AND e.date <= ? GROUP BY e.id HAVING COALESCE(SUM(l.amount), 0) <> 0 OR COUNT(l.n) < 2 LIMIT 5", biz.id, end);
  const net = [...atEnd.values()].reduce((t, n) => t + n, 0);
  check("balanced", "The books balance", !uneven.length && net === 0, "Every entry balances and assets equal liabilities plus equity.",
    () => `${net ? `Out by ${T(Math.abs(net))}. ` : ""}${uneven.length ? `Look at ${uneven.map((e) => e.ref).join(", ")}.` : ""}`.trim(), "fail");

  const posted = 0 - total("SELECT SUM(l.amount) s FROM entries e JOIN entry_lines l ON l.entryId = e.id WHERE e.businessId = ? AND e.source = 'sales' AND e.date >= ? AND e.date <= ? AND l.code IN (?, ?, ?)", biz.id, start, end, A.SALES, A.DISCOUNTS, A.VAT_OUT);
  const sold = total("SELECT SUM(total) s FROM orders WHERE businessId = ? AND status = 'paid' AND closedAt >= ? AND closedAt < ?", biz.id, a, z);
  const held = total(`SELECT SUM(p.amount) s FROM payments p JOIN orders o ON o.id = p.orderId WHERE p.businessId = ? AND p.createdAt < ?
    AND (o.status IN ('open','billing') OR (o.status = 'paid' AND o.closedAt >= ?))`, biz.id, z, z);
  const partPaid = 0 - (atEnd.get(A.PART_PAID) ?? 0);
  check("sales", "Sales agree with the till", posted === sold && partPaid === held, `${T(sold)} sold, all in the books.`,
    () => [posted !== sold && `The till sold ${T(sold)}; the books have ${T(posted)}.`, partPaid !== held && `Part-payments held are ${T(held)}; the books have ${T(partPaid)}.`].filter(Boolean).join(" "), "fail");

  const items = total("SELECT COUNT(*) s FROM stock_items WHERE businessId = ? AND active = 1", biz.id);
  check("stock", "Stock counted", !items || !!get("SELECT 1 FROM stock_counts WHERE businessId = ? AND date >= ? AND date <= ?", biz.id, start, end),
    items ? "Stock was counted this month." : "No stock items are kept.", () => "Count the stock on a day in this month, or cost of sales will be wrong.", "fail");

  const dep = depreciationDue(biz, m);
  check("depreciation", "Depreciation charged", !dep.length, "Nothing is left to charge for the month.",
    () => `${T(dep.reduce((t, d) => t + d.amount, 0))} is still to be charged on ${dep.length} ${dep.length === 1 ? "asset" : "assets"}.`, "fail");

  const pay = payrollState(biz, m);
  check("payroll", "Everyone paid", !pay.due.length, "Nobody is owed pay for the month.", () => `${people(pay.due.length)} not yet paid, ${T(pay.due.reduce((t, s) => t + s.gross, 0))} in all.`);

  const vat = vatHeld(biz, m), declared = vatDeclared(biz, m);
  check("vat", "VAT declared", declared || !vat.any, declared ? "The month's VAT return is in the books." : "There is no VAT to declare.",
    () => `VAT of ${T(0 - vat.out)} on sales and ${T(vat.in)} on purchases is not declared. It cannot be once the month is closed.`, "fail");

  const negative = chart.filter((x) => x.line === "CASH" && (atEnd.get(x.code) ?? 0) < 0);
  check("negative", "No money account below zero", !negative.length, "Every cash, bank and mobile money account is at zero or above.",
    () => `${negative.map((x) => `${x.name} ${T(atEnd.get(x.code)!)}`).join("; ")} at the end of the month.`);

  const cash = !!atEnd.get(A.CASH) || !!get("SELECT 1 FROM entry_lines l JOIN entries e ON e.id = l.entryId WHERE l.businessId = ? AND l.code = ? AND e.date >= ? AND e.date <= ?", biz.id, A.CASH, start, end);
  check("counted", "Cash counted", !cash || !!get("SELECT 1 FROM money_counts WHERE businessId = ? AND account = ? AND date >= ? AND date <= ?", biz.id, A.CASH, start, end),
    cash ? "Cash was counted this month." : "There was no cash in the month.", () => `The books say ${T(atEnd.get(A.CASH) ?? 0)} of cash and nobody has counted it this month.`);

  const big = all<{ ref: string; name: string; amount: number }>(
    `SELECT e.ref, x.name, l.amount FROM entries e JOIN entry_lines l ON l.entryId = e.id JOIN accounts x ON x.businessId = l.businessId AND x.code = l.code
     WHERE e.businessId = ? AND e.date >= ? AND e.date <= ? AND x.line = 'ADMIN_EXPENSES' AND l.amount >= ? AND x.code NOT IN (${NEVER_CAPITAL.map(() => "?").join(",")})
       AND e.source <> 'reversal' AND NOT EXISTS (SELECT 1 FROM entries r WHERE r.reversalOf = e.id) ORDER BY l.amount DESC, e.ref LIMIT 5`, biz.id, start, end, CAPITAL, ...NEVER_CAPITAL);
  check("capital", "Large costs looked at", !big.length, `No single running cost of ${T(CAPITAL)} or more.`, () => `Make sure these are not equipment: ${big.map((l) => `${l.ref} ${l.name} ${T(l.amount)}`).join("; ")}.`);

  const bills = total("SELECT SUM(amount) s FROM bills WHERE businessId = ? AND date <= ?", biz.id, end) - total("SELECT SUM(amount) s FROM bill_payments WHERE businessId = ? AND date <= ?", biz.id, end);
  const owed = 0 - (atEnd.get(A.SUPPLIERS) ?? 0);
  check("suppliers", "Suppliers agree with the bills", owed === bills, `${T(owed)} owed to suppliers.`, () => `Unpaid bills come to ${T(bills)}; the books have ${T(owed)}.`);

  const { register: r, ledger: l } = assetTotals(biz);
  check("assets", "Equipment agrees with the books", r.cost === l.cost && r.depreciation === l.depreciation, `${T(l.netBookValue)} of equipment.`,
    () => `The register has ${T(r.cost)} at cost less ${T(r.depreciation)}; the books have ${T(l.cost)} less ${T(l.depreciation)}.`);

  const wages = mv.get(A.WAGES) ?? 0, statutory = chart.some((x) => x.code.startsWith("602") && mv.get(x.code));
  check("wages", "Employer charges on wages", wages <= 0 || statutory || !pay.employerCharges, wages <= 0 ? "No wages in the month." : statutory ? "Employer charges are in the books." : "No employer charges are expected.",
    () => `Wages of ${T(wages)} carry no NSSF, WCF or SDL.`);

  const open = total("SELECT COUNT(*) s FROM orders WHERE businessId = ? AND status IN ('open','billing') AND createdAt >= ? AND createdAt < ?", biz.id, a, z);
  check("open_orders", "No orders left open", !open, "Every order of the month is paid or void.", () => `${open} ${open === 1 ? "order" : "orders"} from the month still open.`);
  return out;
}

export function closeView(biz: BizRow, wanted?: string, now = Date.now()): CloseView {
  const { booksFrom } = books(biz), closed = closedThrough(biz.id), first = monthOf(booksFrom);
  const m = bookMonth(biz, wanted ?? (closed ? addMonths(closed, 1) : first), now);
  const log = new Map(all<{ month: string; closedAt: number; closedBy: string }>(
    "SELECT c.month, c.closedAt, COALESCE((SELECT name FROM staff WHERE id = c.closedBy AND businessId = c.businessId), c.closedBy) closedBy FROM closed_months c WHERE c.businessId = ? AND c.reopenedAt IS NULL", biz.id)
    .map(({ month, ...x }) => [month, x]));
  const months: CloseView["months"] = [];
  for (let x = monthOf(today(now)); x >= first && months.length < 120; x = addMonths(x, -1)) months.push({ month: x, closed: !!closed && x <= closed, ...log.get(x) });
  return { month: m, closed: !!closed && m <= closed, checks: checks(biz, m, now), months };
}

export const monthBody = z.object({ month });
export function closeMonth(biz: BizRow, staff: StaffRow, b: z.infer<typeof monthBody>, now = Date.now()): CloseView {
  const m = bookMonth(biz, b.month, now), closed = closedThrough(biz.id);
  if (closed && m <= closed) throw conflict("already_closed", `${m} is already closed`);
  for (let d = monthStart(m); d <= monthEnd(m); d = addDays(d, 1)) syncSalesDay(biz.id, d, now);   // idempotent; a day that failed to post is put right here
  const failed = checks(biz, m, now).filter((c) => c.status === "fail");
  if (failed.length) throw conflict("checks_failed", `Fix these first: ${failed.map((c) => c.name).join(", ")}`);
  run("INSERT INTO closed_months (businessId, month, closedAt, closedBy) VALUES (?,?,?,?)", biz.id, m, now, staff.id);
  return closeView(biz, m, now);
}
export function reopenMonth(biz: BizRow, staff: StaffRow, b: z.infer<typeof monthBody>, now = Date.now()): CloseView {
  books(biz);
  if (closedThrough(biz.id) !== b.month) throw conflict("not_latest", "Only the latest closed month can be reopened");
  run("UPDATE closed_months SET reopenedAt = ?, reopenedBy = ? WHERE businessId = ? AND month = ? AND reopenedAt IS NULL", now, staff.id, biz.id, b.month);
  return closeView(biz, b.month, now);
}
