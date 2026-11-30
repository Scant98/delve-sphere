// Money in, out and between accounts, and counting what is there. Call write functions inside tx().
import { z } from "zod";
import type { Line, MoneyCount, MoneyView } from "../../lib/books.ts";
import { vatOf } from "../../lib/money.ts";
import { all, bool, get, run } from "../db.ts";
import { id, optText, text, unprocessable } from "../http.ts";
import type { BizRow, StaffRow } from "../auth.ts";
import { A, account, accounts, moneyAccount, type AccountRow } from "./chart.ts";
import { MAX_MONEY, amount, balanceOf, books, booksRow, date, listEntries, movements, owned, postEntry, replay, type DraftLine } from "./ledger.ts";
import { checkDay, receiveParts, stockParts } from "./stock.ts";

// ---------- what money can be for ----------
const SYSTEM_COSTS: string[] = [A.STOCK_CHANGE, A.WAGES, A.NSSF_COST, A.WCF_COST, A.SDL_COST, A.CASH_SHORT, A.DEPRECIATION, A.INCOME_TAX];
/** Costs people may choose; the rest are posted by the system (payroll, depreciation, stock counts, tax). */
export const isCost = (a: AccountRow) => bool(a.active) && a.type === "EXPENSE" && !SYSTEM_COSTS.includes(a.code);
const SYSTEM_OWED: string[] = [A.SUPPLIERS, A.PART_PAID, A.VAT_OUT, A.VAT_IN];
const PAID_OUT_ONLY: string[] = [A.PAYE, A.NSSF, A.WCF, A.SDL, A.TAX_OWED];
const TILL_INCOME: string[] = [A.SALES, A.DISCOUNTS, A.REFUNDS, A.DISPOSAL_GAIN];
const owing = (a: AccountRow) => a.line === "RECEIVABLES" || a.line === "CURRENT_ASSETS" || (a.type === "LIABILITY" && !SYSTEM_OWED.includes(a.code));
const canOut = (a: AccountRow) => bool(a.active) && (isCost(a) || owing(a) || a.line === "EQUITY_DRAWINGS" || a.code === A.REFUNDS);
const canIn = (a: AccountRow) => bool(a.active) && (isCost(a) || (owing(a) && !PAID_OUT_ONLY.includes(a.code)) || a.line === "EQUITY_CAPITAL" || (a.type === "INCOME" && !TILL_INCOME.includes(a.code)));

/** The VAT rate to split out (0 when not claimed). Read fresh: the rate may have changed since sign-in. */
export function claimRate(biz: BizRow, vat: boolean): number {
  if (!vat) return 0;
  const r = booksRow(biz.id).vatRatePercent;
  if (r <= 0) throw unprocessable("This business does not charge VAT");
  return r;
}

// ---------- in, out, transfer ----------
export const moneyBody = z.object({
  id, kind: z.enum(["out", "in", "transfer"]), date, account: z.string().max(10), code: z.string().max(10), amount, memo: text(200),
  vat: z.boolean().default(false), fee: z.number().int().min(0).max(MAX_MONEY).default(0), stock: stockParts,
});
export function postMoney(biz: BizRow, staff: StaffRow, b: z.infer<typeof moneyBody>, now = Date.now()) {
  const ex = replay(biz, b.id, "money", "transfer");
  if (ex) return { entry: ex, created: false };
  books(biz);
  const from = moneyAccount(biz.id, b.account).code;
  if (b.kind !== "out" && b.stock.length) throw unprocessable("Goods can only be received with money out");
  let lines: DraftLine[], rate = 0;
  if (b.kind === "transfer") {
    if (b.vat) throw unprocessable("A transfer has no VAT");
    if (moneyAccount(biz.id, b.code).code === from) throw unprocessable("Choose a different account to move the money to");
    lines = [{ code: b.code, amount: b.amount }, { code: from, amount: -b.amount }];
  } else {
    const a = account(biz.id, b.code), out = b.kind === "out";
    if (!a || !(out ? canOut(a) : canIn(a))) throw unprocessable(`Money ${b.kind} cannot be put to ${b.code}`);
    if (b.vat && a.type !== "INCOME" && a.type !== "EXPENSE") throw unprocessable("VAT only applies to income and costs");
    if (!out && b.fee) throw unprocessable("A fee goes with money out or a transfer");
    rate = claimRate(biz, b.vat);
    const vat = vatOf(b.amount, rate), sign = out ? 1 : -1;
    lines = [{ code: a.code, amount: sign * (b.amount - vat) }, { code: a.type === "EXPENSE" ? A.VAT_IN : A.VAT_OUT, amount: sign * vat }, { code: from, amount: -sign * b.amount }];
    if (!out) lines.reverse();                                    // debit first
  }
  if (b.fee) { lines.splice(-1, 0, { code: A.BANK_CHARGES, amount: b.fee, note: "Fee" }); lines[lines.length - 1].amount -= b.fee; }
  const entry = postEntry(biz, staff, { id: b.id, date: b.date, memo: b.memo, source: b.kind === "transfer" ? "transfer" : "money", lines }, now);
  receiveParts(biz, staff, b.id, b.date, b.stock, b.amount, rate, now);
  return { entry, created: true };
}

// ---------- counting ----------
export const countBody = z.object({ id, account: z.string().max(10), date, counted: z.number().int().min(-MAX_MONEY).max(MAX_MONEY), note: optText(200) });
export function postCount(biz: BizRow, staff: StaffRow, b: z.infer<typeof countBody>, now = Date.now()) {
  if (owned("money_counts", b.id, biz)) return { count: count(biz, b.id), created: false };
  checkDay(biz, b.date, now);
  const a = moneyAccount(biz.id, b.account), notes = a.code === A.CASH || a.code === A.PETTY;
  if (notes && b.counted < 0) throw unprocessable("A count of cash cannot be less than nothing");
  if (get("SELECT 1 FROM money_counts WHERE businessId = ? AND account = ? AND date > ?", biz.id, a.code, b.date)) throw unprocessable(`${a.name} has been counted on a later day`);
  const expected = balanceOf(biz.id, a.code, b.date), diff = b.counted - expected;
  if (diff) postEntry(biz, staff, {
    id: b.id, date: b.date, memo: `Count of ${a.name}${b.note ? `: ${b.note}` : ""}`, source: "count",
    lines: [{ code: a.code, amount: diff }, { code: notes ? A.CASH_SHORT : A.BANK_CHARGES, amount: -diff }],
  }, now);
  run("INSERT INTO money_counts (id, businessId, account, date, expected, counted, note, entryId, staffId, createdAt) VALUES (?,?,?,?,?,?,?,?,?,?)",
    b.id, biz.id, a.code, b.date, expected, b.counted, b.note ?? null, diff ? b.id : null, staff.id, now);
  return { count: count(biz, b.id), created: true };
}

// ---------- views ----------
interface CountRow { id: string; account: string; date: string; expected: number; counted: number; note: string | null; staffName: string | null; createdAt: number }
const toCount = (c: CountRow): MoneyCount => ({
  id: c.id, account: c.account, date: c.date, expected: c.expected, counted: c.counted, difference: c.counted - c.expected,
  ...(c.note ? { note: c.note } : {}), ...(c.staffName ? { staffName: c.staffName } : {}), createdAt: c.createdAt,
});
const SEL = "SELECT c.*, (SELECT name FROM staff WHERE id = c.staffId) staffName FROM money_counts c";
const count = (biz: BizRow, countId: string) => toCount(get<CountRow>(`${SEL} WHERE c.id = ? AND c.businessId = ?`, countId, biz.id)!);

export function moneyView(biz: BizRow): MoneyView {
  books(biz);
  const rows = accounts(biz.id), bal = movements(biz.id, "0000-01-01", "9999-12-31");
  const last = new Map(all<CountRow>(`${SEL} WHERE c.businessId = ? AND NOT EXISTS (SELECT 1 FROM money_counts x WHERE x.businessId = c.businessId AND x.account = c.account AND (x.date, x.rowid) > (c.date, c.rowid))`, biz.id).map((c) => [c.account, toCount(c)]));
  const choice = (a: AccountRow): { code: string; name: string; line: Line } => ({ code: a.code, name: a.name, line: a.line });
  return {
    accounts: rows.filter((a) => a.line === "CASH").map((a) => { const lastCount = last.get(a.code); return { code: a.code, name: a.name, active: bool(a.active), balance: bal.get(a.code) ?? 0, ...(lastCount ? { lastCount } : {}) }; }),
    outCodes: rows.filter(canOut).map(choice), inCodes: rows.filter(canIn).map(choice),
    recent: listEntries(biz, { sources: ["money", "transfer", "count"], limit: 50 }).entries,
  };
}
