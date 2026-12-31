// The only place that writes `entries` / `entry_lines`. Call write functions inside tx().
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { SOURCES, type AccountLedger, type BooksInfo, type Entry, type Source } from "../../lib/books.ts";
import { vatOf } from "../../lib/money.ts";
import type { PaymentMethod } from "../../lib/types.ts";
import { all, get, run } from "../db.ts";
import { conflict, id, notFound, optText, text, unprocessable } from "../http.ts";
import { DAY, eatDate, eatDateToMs } from "../time.ts";
import type { BizRow, StaffRow } from "../auth.ts";
import { A, addedAccounts, methodAccount, account, accounts, defaultAccounts, natural, seedChart, toAccount, type AccountRow } from "./chart.ts";

// ---------- dates ----------
export const MAX_MONEY = 100_000_000_000;
const realDate = (s: string) => eatDate(eatDateToMs(s)) === s;
export const date = z.string().regex(/^(19|20)\d{2}-\d{2}-\d{2}$/, "use YYYY-MM-DD").refine((s) => !Number.isNaN(eatDateToMs(s)) && realDate(s), "not a real date");
export const month = z.string().regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/, "use YYYY-MM");
export const amount = z.number().int().min(1).max(MAX_MONEY);
export const monthOf = (d: string) => d.slice(0, 7);
export const addDays = (d: string, n: number) => eatDate(eatDateToMs(d) + n * DAY);
export const addMonths = (m: string, n: number) => {
  const i = Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1 + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
};
export const monthStart = (m: string) => `${m}-01`;
export const monthEnd = (m: string) => addDays(monthStart(addMonths(m, 1)), -1);
export const today = (now = Date.now()) => eatDate(now);
/** First day of the financial year `d` falls in. */
export function yearStart(d: string, yearEndMonth: number): string {
  const m = Number(d.slice(5, 7)), y = Number(d.slice(0, 4));
  const first = (yearEndMonth % 12) + 1;
  return `${m >= first ? y : y - 1}-${String(first).padStart(2, "0")}-01`;
}
/** Month-end postings made before the month is over are dated today. */
export const postingDate = (m: string, now = Date.now()) => { const e = monthEnd(m), t = today(now); return e < t ? e : t; };
/** Parse a query parameter with one of the schemas above (undefined when absent). */
export function q<T>(p: URLSearchParams, key: string, schema: z.ZodType<T>): T | undefined {
  const raw = p.get(key);
  if (raw === null || raw === "") return undefined;
  const r = schema.safeParse(raw);
  if (!r.success) throw unprocessable(`${key}: ${r.error.issues[0].message}`);
  return r.data;
}

// ---------- state ----------
export interface BooksRow { booksFrom: string | null; yearEndMonth: number; incomeTaxPercent: number; vatRatePercent: number; payrollCharges: string }
export const booksRow = (businessId: string) =>
  get<BooksRow>("SELECT booksFrom, yearEndMonth, incomeTaxPercent, vatRatePercent, payrollCharges FROM businesses WHERE id = ?", businessId)!;
/** The books' settings, or 409 when they are not set up. Read fresh: `biz` is the row at authentication time. */
export function books(biz: BizRow): BooksRow & { booksFrom: string } {
  const b = booksRow(biz.id);
  if (!b.booksFrom) throw conflict("books_not_set_up", "Set up the books first");
  return b as BooksRow & { booksFrom: string };
}
export const closedThrough = (businessId: string) =>
  get<{ m: string | null }>("SELECT MAX(month) m FROM closed_months WHERE businessId = ? AND reopenedAt IS NULL", businessId)!.m;
export const isClosed = (businessId: string, d: string) => { const c = closedThrough(businessId); return !!c && monthOf(d) <= c; };

/** Signed balance (debit positive) of one account, up to and including `asOf`. */
export const balanceOf = (businessId: string, code: string, asOf = "9999-12-31") =>
  get<{ s: number }>("SELECT COALESCE(SUM(l.amount), 0) s FROM entry_lines l JOIN entries e ON e.id = l.entryId WHERE l.businessId = ? AND l.code = ? AND e.date <= ?", businessId, code, asOf)!.s;
/** Signed balance per account code for entries dated within [from, to]. */
export const movements = (businessId: string, from: string, to: string) =>
  new Map(all<{ code: string; s: number }>(
    "SELECT l.code, SUM(l.amount) s FROM entries e JOIN entry_lines l ON l.entryId = e.id WHERE e.businessId = ? AND e.date >= ? AND e.date <= ? GROUP BY l.code", businessId, from, to)
    .filter((r) => r.s !== 0).map((r) => [r.code, r.s]));

// ---------- posting ----------
export interface DraftLine { code: string; amount: number; note?: string | null }
export interface Draft { id: string; date: string; memo: string; source: Source; lines: DraftLine[]; reversalOf?: string }

/** Same id, same business, same kind = a replay (return it); anything else already using the id = conflict. */
export function replay(biz: BizRow, entryId: string, ...sources: Source[]): Entry | null {
  const e = get<{ businessId: string; source: Source }>("SELECT businessId, source FROM entries WHERE id = ?", entryId);
  if (!e) return null;
  if (e.businessId !== biz.id || !sources.includes(e.source)) throw conflict("id_conflict", "Entry id already in use");
  return entry(biz, entryId);
}
/** Like `replay` for a register table keyed by id: true when this business already has the row. */
export function owned(table: "suppliers" | "bills" | "bill_payments" | "stock_items" | "stock_moves" | "stock_counts" | "money_counts" | "employees" | "absences" | "payroll_runs" | "assets", rowId: string, biz: BizRow): boolean {
  const r = get<{ businessId: string }>(`SELECT businessId FROM ${table} WHERE id = ?`, rowId);
  if (r && r.businessId !== biz.id) throw conflict("id_conflict", "Id already in use");
  return !!r;
}

function checkDate(biz: BizRow, d: string, now: number) {
  const b = books(biz);
  if (d > today(now)) throw unprocessable(`${d} has not happened yet`);
  if (d < b.booksFrom) throw unprocessable(`The books start on ${b.booksFrom}`);
  if (isClosed(biz.id, d)) throw conflict("month_closed", `${monthOf(d)} is closed`);
}

/** Post one balanced entry. Every figure in every statement comes from here. Zero lines are dropped; same code + note lines stay separate. */
export function postEntry(biz: BizRow, staff: StaffRow, d: Draft, now = Date.now()): Entry {
  checkDate(biz, d.date, now);
  const lines = d.lines.filter((l) => l.amount !== 0);
  if (lines.length < 2) throw unprocessable("An entry needs at least two lines");
  for (const l of lines) {
    if (!Number.isSafeInteger(l.amount) || Math.abs(l.amount) > MAX_MONEY) throw unprocessable("Amounts must be whole shillings");
    const a = account(biz.id, l.code);
    if (!a) throw unprocessable(`No account ${l.code}`);
    if (!a.active && d.source !== "reversal") throw unprocessable(`${a.code} ${a.name} is no longer in use`);
  }
  const off = lines.reduce((t, l) => t + l.amount, 0);
  if (off !== 0) throw unprocessable(`Entry is out of balance by ${Math.abs(off)}`);
  const n = get<{ n: number }>("UPDATE businesses SET entrySeq = entrySeq + 1 WHERE id = ? RETURNING entrySeq AS n", biz.id)!.n;
  insert(biz.id, { ...d, lines }, `J-${String(n).padStart(6, "0")}`, staff.id, now);
  return entry(biz, d.id);
}
function insert(businessId: string, d: Draft, ref: string, staffId: string | null, now: number) {
  if (get("SELECT 1 FROM entries WHERE id = ?", d.id)) throw conflict("id_conflict", "Entry id already in use");
  run("INSERT INTO entries (id, businessId, date, ref, memo, source, staffId, reversalOf, createdAt) VALUES (?,?,?,?,?,?,?,?,?)",
    d.id, businessId, d.date, ref, d.memo, d.source, staffId, d.reversalOf ?? null, now);
  putLines(businessId, d.id, d.lines);
}
function putLines(businessId: string, entryId: string, lines: DraftLine[]) {
  lines.forEach((l, i) => run("INSERT INTO entry_lines (entryId, n, businessId, code, amount, note) VALUES (?,?,?,?,?,?)", entryId, i, businessId, l.code, l.amount, l.note ?? null));
}

export const manualBody = z.object({
  id, date, memo: text(200),
  lines: z.array(z.object({ code: z.string().max(10), amount: z.number().int().min(-MAX_MONEY).max(MAX_MONEY).refine((n) => n !== 0, "must not be zero"), note: optText(200) })).min(2).max(60),
});
export function postManual(biz: BizRow, staff: StaffRow, b: z.infer<typeof manualBody>, now = Date.now()) {
  const ex = replay(biz, b.id, "manual");
  if (ex) return { entry: ex, created: false };
  return { entry: postEntry(biz, staff, { ...b, source: "manual" }, now), created: true };
}

// ---------- sales, posted from the till ----------
/** Recompute one day's sales entry from the orders (idempotent; same transaction as the payment). No-op before the books start. */
export function syncSalesDay(businessId: string, day: string, now = Date.now()) {
  const from = booksRow(businessId).booksFrom;
  if (!from || day < from) return;
  const a = eatDateToMs(day), z = a + DAY;
  const lines = new Map<string, number>();
  const add = (code: string, n: number) => lines.set(code, (lines.get(code) ?? 0) + n);
  let taken = 0, total = 0;
  for (const p of all<{ method: PaymentMethod; s: number }>("SELECT method, SUM(amount) s FROM payments WHERE businessId = ? AND createdAt >= ? AND createdAt < ? GROUP BY method", businessId, a, z)) {
    add(methodAccount(businessId, p.method), p.s); taken += p.s;
  }
  for (const o of all<{ total: number; discount: number; paid: number; vatRate: number }>(
    "SELECT total, discount, paid, vatRate FROM orders WHERE businessId = ? AND status = 'paid' AND closedAt >= ? AND closedAt < ?", businessId, a, z)) {
    const vat = vatOf(o.total, o.vatRate), off = o.discount - vatOf(o.discount, o.vatRate), change = o.paid - o.total;
    add(A.SALES, -(o.total - vat + off)); add(A.DISCOUNTS, off); add(A.VAT_OUT, -vat);
    add(A.CASH, -change);                                   // change is always handed back in cash
    taken -= change; total += o.total;
  }
  add(A.PART_PAID, total - taken);
  const out = [...lines].filter(([, n]) => n !== 0).sort(([x], [y]) => (x < y ? -1 : 1)).map(([code, n]) => ({ code, amount: n }));
  const ref = `S-${day}`;
  const ex = get<{ id: string }>("SELECT id FROM entries WHERE businessId = ? AND ref = ?", businessId, ref);
  if (ex) {
    run("DELETE FROM entry_lines WHERE entryId = ?", ex.id);
    if (out.length) putLines(businessId, ex.id, out);
    else { run("UPDATE bank_lines SET entryId = NULL, lineN = NULL WHERE entryId = ?", ex.id); run("DELETE FROM entries WHERE id = ?", ex.id); }
  } else if (out.length) insert(businessId, { id: randomUUID(), date: day, memo: `Sales ${day}`, source: "sales", lines: out }, ref, null, now);
}

// ---------- set-up ----------
export const setupBody = z.object({
  from: date, yearEndMonth: z.number().int().min(1).max(12).optional(),
  balances: z.array(z.object({ code: z.string().max(10), amount: z.number().int().min(-MAX_MONEY).max(MAX_MONEY) })).max(200).default([])
    .refine((b) => new Set(b.map((x) => x.code)).size === b.length, "duplicate account"),
});
/** Debit-positive amount from one entered "in the account's own direction" (contra accounts run the other way). */
const ownToSigned = (a: AccountRow, n: number) => natural(a.type, a.contra ? -n : n);

export function setup(biz: BizRow, staff: StaffRow, b: z.infer<typeof setupBody>, now = Date.now()): BooksInfo {
  if (b.from > today(now)) throw unprocessable("The books cannot start in the future");
  if (closedThrough(biz.id)) throw conflict("month_closed", "A month has been closed; reopen it before changing the opening position");
  if (get("SELECT 1 FROM entries WHERE businessId = ? AND source NOT IN ('sales','opening') AND date < ?", biz.id, b.from)
    || get("SELECT 1 FROM depreciations d JOIN assets a ON a.id = d.assetId WHERE a.businessId = ? AND d.month < ?", biz.id, monthOf(b.from))
    || get("SELECT 1 FROM stock_moves WHERE businessId = ? AND date < ?", biz.id, b.from) || get("SELECT 1 FROM money_counts WHERE businessId = ? AND date < ?", biz.id, b.from)
    || get("SELECT 1 FROM stock_counts WHERE businessId = ? AND date < ?", biz.id, b.from))
    throw conflict("has_entries", "Entries already exist before that date");
  if (get("SELECT 1 FROM assets WHERE businessId = ? AND openingDepreciation > 0 AND boughtOn >= ?", biz.id, b.from)) throw conflict("has_entries", "An asset with depreciation already charged was bought after that day");
  if (get("SELECT 1 FROM bills WHERE businessId = ? AND entryId IS NULL AND date >= ?", biz.id, b.from)) throw conflict("has_entries", "A bill recorded as already owed is dated after that day");
  seedChart(biz.id);
  for (const m of addedAccounts(biz.id)) if (!m.removed) methodAccount(biz.id, m.method);
  const start = eatDateToMs(b.from);
  run("UPDATE businesses SET booksFrom = ?, yearEndMonth = COALESCE(?, yearEndMonth) WHERE id = ?", b.from, b.yearEndMonth ?? null, biz.id);
  const gone = "SELECT id FROM entries WHERE businessId = ? AND (source = 'opening' OR (source = 'sales' AND date < ?))";
  run(`UPDATE bank_lines SET entryId = NULL, lineN = NULL WHERE entryId IN (${gone})`, biz.id, b.from);   // untick statement lines first
  run(`DELETE FROM entries WHERE id IN (${gone})`, biz.id, b.from);

  const lines: DraftLine[] = [];
  for (const { code, amount: n } of b.balances) {
    const a = account(biz.id, code);
    if (!a || !a.active) throw unprocessable(`No account ${code}`);
    if (a.type === "INCOME" || a.type === "EXPENSE" || code === A.RETAINED || code === A.PART_PAID) throw unprocessable(`${code} ${a.name} has no opening balance to enter`);
    if (n) lines.push({ code, amount: ownToSigned(a, n) });
  }
  // Part-payments taken before the start on orders that close after it: the cash is in the opening balance, the sale is not yet made.
  const held = get<{ s: number }>(
    `SELECT COALESCE(SUM(p.amount), 0) s FROM payments p JOIN orders o ON o.id = p.orderId
     WHERE p.businessId = ? AND p.createdAt < ? AND (o.status IN ('open','billing') OR (o.status = 'paid' AND o.closedAt >= ?))`, biz.id, start, start)!.s;
  if (held) lines.push({ code: A.PART_PAID, amount: -held });
  const diff = lines.reduce((t, l) => t + l.amount, 0);
  if (diff) lines.push({ code: A.RETAINED, amount: -diff });
  if (lines.length) insert(biz.id, { id: randomUUID(), date: addDays(b.from, -1), memo: `Opening balances at the start of ${b.from}`, source: "opening", lines }, "OPENING", staff.id, now);

  const days = all<{ d: number }>(
    `SELECT DISTINCT CAST((t - ?) / ? AS INTEGER) d FROM (SELECT createdAt t FROM payments WHERE businessId = ? UNION ALL SELECT closedAt FROM orders WHERE businessId = ? AND status = 'paid') WHERE t >= ?`,
    start, DAY, biz.id, biz.id, start);
  for (const { d } of days) syncSalesDay(biz.id, eatDate(start + d * DAY), now);
  return info(biz, now);
}

export const settingsBody = z.object({
  yearEndMonth: z.number().int().min(1).max(12).optional(), incomeTaxPercent: z.number().int().min(0).max(60).optional(),
  payroll: z.object({ paye: z.boolean(), nssf: z.boolean(), wcf: z.boolean(), sdl: z.boolean() }).optional(),
});
export function patchSettings(biz: BizRow, b: z.infer<typeof settingsBody>): BooksInfo {
  if (b.yearEndMonth && b.yearEndMonth !== booksRow(biz.id).yearEndMonth && closedThrough(biz.id)) throw conflict("month_closed", "The financial year cannot change once a month is closed");
  run("UPDATE businesses SET yearEndMonth = COALESCE(?, yearEndMonth), incomeTaxPercent = COALESCE(?, incomeTaxPercent), payrollCharges = COALESCE(?, payrollCharges) WHERE id = ?",
    b.yearEndMonth ?? null, b.incomeTaxPercent ?? null, b.payroll ? JSON.stringify(b.payroll) : null, biz.id);
  return info(biz);
}

// ---------- reads ----------
export function info(biz: BizRow, now = Date.now()): BooksInfo {
  const b = booksRow(biz.id);
  const bal = movements(biz.id, "0000-01-01", "9999-12-31");
  const rows = b.booksFrom ? accounts(biz.id) : [...defaultAccounts(), ...addedAccounts(biz.id).filter((a) => !a.removed)].sort((x, y) => x.code.localeCompare(y.code));
  const first = get<{ t: number | null }>("SELECT MIN(closedAt) t FROM orders WHERE businessId = ? AND status = 'paid'", biz.id)!.t;
  const openId = get<{ id: string }>("SELECT id FROM entries WHERE businessId = ? AND source = 'opening'", biz.id)?.id;
  const by = new Map(rows.map((a) => [a.code, a]));
  return {
    from: b.booksFrom, suggestedFrom: `${eatDate(first ?? now).slice(0, 7)}-01`, today: today(now), yearEndMonth: b.yearEndMonth,
    incomeTaxPercent: b.incomeTaxPercent, vatRatePercent: b.vatRatePercent, payroll: JSON.parse(b.payrollCharges), closedThrough: closedThrough(biz.id),
    accounts: rows.map((a) => toAccount(a, bal.get(a.code) ?? 0)),
    opening: openId ? all<{ code: string; amount: number }>("SELECT code, amount FROM entry_lines WHERE entryId = ?", openId)
      .filter((l) => l.code !== A.RETAINED && l.code !== A.PART_PAID)
      .map((l) => { const a = by.get(l.code)!; return { code: l.code, amount: ownToSigned(a, l.amount) }; }) : [],
  };
}

type Row = Record<string, unknown>;
const toEntry = (r: Row): Entry => ({
  id: r.id as string, date: r.date as string, ref: r.ref as string, memo: r.memo as string, source: r.source as Source, createdAt: r.createdAt as number,
  ...(r.staffName ? { staffName: r.staffName as string } : {}), ...(r.reversalOf ? { reversalOf: r.reversalOf as string } : {}), ...(r.reversedBy ? { reversedBy: r.reversedBy as string } : {}),
  lines: all<{ code: string; name: string; amount: number; note: string | null }>(
    "SELECT l.code, a.name, l.amount, l.note FROM entry_lines l JOIN accounts a ON a.businessId = l.businessId AND a.code = l.code WHERE l.entryId = ? ORDER BY l.n", r.id as string)
    .map((l) => ({ code: l.code, name: l.name, amount: l.amount, ...(l.note ? { note: l.note } : {}) })),
});
const SEL = "SELECT e.*, (SELECT name FROM staff WHERE id = e.staffId) AS staffName, (SELECT id FROM entries x WHERE x.reversalOf = e.id) AS reversedBy FROM entries e";
export function entry(biz: BizRow, entryId: string): Entry {
  const r = get(`${SEL} WHERE e.id = ? AND e.businessId = ?`, entryId, biz.id);
  if (!r) throw notFound("Entry");
  return toEntry(r);
}
const whole = (n: number | undefined, or: number, min: number, max: number) => Math.min(max, Math.max(min, Math.trunc(n ?? or)));
/** Newest first. `sources` filters by source; used by the journal and the money page. */
export function listEntries(biz: BizRow, f: { from?: string; to?: string; sources?: Source[]; code?: string; text?: string; limit?: number; offset?: number }) {
  const w = ["e.businessId = ?"]; const p: (string | number)[] = [biz.id];
  if (f.from) { w.push("e.date >= ?"); p.push(f.from); }
  if (f.to) { w.push("e.date <= ?"); p.push(f.to); }
  if (f.sources?.length) { w.push(`e.source IN (${f.sources.map(() => "?").join(",")})`); p.push(...f.sources); }
  if (f.code) { w.push("EXISTS (SELECT 1 FROM entry_lines l WHERE l.entryId = e.id AND l.code = ?)"); p.push(f.code); }
  if (f.text) { w.push("(instr(lower(e.memo), lower(?)) > 0 OR instr(lower(e.ref), lower(?)) > 0)"); p.push(f.text, f.text); }
  const where = w.join(" AND ");
  return {
    total: get<{ n: number }>(`SELECT COUNT(*) n FROM entries e WHERE ${where}`, ...p)!.n,
    entries: all(`${SEL} WHERE ${where} ORDER BY e.date DESC, e.createdAt DESC, e.rowid DESC LIMIT ? OFFSET ?`, ...p, whole(f.limit, 50, 1, 200), whole(f.offset, 0, 0, 1e9)).map(toEntry),
  };
}
export function entriesQuery(biz: BizRow, p: URLSearchParams) {
  const src = p.get("source")?.split(",").filter(Boolean) as Source[] | undefined;
  if (src && !src.every((s) => (SOURCES as readonly string[]).includes(s))) throw unprocessable("invalid source filter");
  return listEntries(biz, { from: q(p, "from", date), to: q(p, "to", date), sources: src, code: p.get("code") || undefined, text: p.get("q")?.slice(0, 100) || undefined,
    limit: Number(p.get("limit")) || undefined, offset: Number(p.get("offset")) || undefined });
}

const MAX_LINES = 5000;
export function accountLedger(biz: BizRow, code: string, p: URLSearchParams, now = Date.now()): AccountLedger {
  const b = books(biz), a = account(biz.id, code);
  if (!a) throw notFound("Account");
  const to = q(p, "to", date) ?? today(now), from = q(p, "from", date) ?? (monthStart(monthOf(to)) < b.booksFrom ? b.booksFrom : monthStart(monthOf(to)));
  if (to < from) throw unprocessable("'to' must not be before 'from'");
  const closing = balanceOf(biz.id, code, to);
  const rows = all<{ entryId: string; date: string; ref: string; memo: string; source: Source; note: string | null; amount: number }>(
    `SELECT e.id entryId, e.date, e.ref, e.memo, e.source, l.note, l.amount FROM entry_lines l JOIN entries e ON e.id = l.entryId
     WHERE l.businessId = ? AND l.code = ? AND e.date >= ? AND e.date <= ? ORDER BY e.date DESC, e.createdAt DESC, e.rowid DESC, l.n DESC LIMIT ?`, biz.id, code, from, to, MAX_LINES + 1);
  // The newest lines, so the last running balance is always the closing one; `opening` is the balance before the first line shown.
  const truncated = rows.length > MAX_LINES, shown = rows.slice(0, MAX_LINES).reverse(), opening = closing - shown.reduce((t, l) => t + l.amount, 0);
  let bal = opening;
  const lines = shown.map(({ note, ...l }) => ({ ...l, ...(note ? { note } : {}), balance: (bal += l.amount) }));
  return { account: toAccount(a, balanceOf(biz.id, code)), from, to, opening, closing, truncated, lines };
}
