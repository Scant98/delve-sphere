// Bank statement lines ticked off against the ledger lines of one money account (SPEC §11 "Bank statement").
// A register beside the ledger: nothing here posts except `post`, which goes through postMoney. Call write functions inside tx().
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { BankLine, BankStatus, BankView, ImportResult, LedgerLine } from "../../lib/bank.ts";
import { all, get, run } from "../db.ts";
import { conflict, id, notFound, optText, text, unprocessable } from "../http.ts";
import type { BizRow, StaffRow } from "../auth.ts";
import { account as accountRow, accounts } from "./chart.ts";
import { MAX_MONEY, addDays, balanceOf, books, date } from "./ledger.ts";
import { postMoney } from "./money.ts";

const code = z.string().max(10);
const MATCH_DAYS = 3;

/** A money account of this business (retired ones still show their statement). */
function bankAccount(biz: BizRow, c: string) {
  const a = accountRow(biz.id, c);
  if (!a || a.line !== "CASH") throw unprocessable("Choose a bank, cash or mobile money account");
  return a;
}

// A tick only counts while the ledger line still fits: same account and amount, entry not reversed and not a reversal.
// (A day's sales entry is recomputed as payments come in, so its lines can move under a tick.)
const LIVE_ENTRY = "e.reversalOf IS NULL AND NOT EXISTS (SELECT 1 FROM entries x WHERE x.reversalOf = e.id)";
const FITS = `EXISTS (SELECT 1 FROM entry_lines l JOIN entries e ON e.id = l.entryId
  WHERE l.entryId = b.entryId AND l.n = b.lineN AND l.businessId = b.businessId AND l.code = b.account AND l.amount = b.amount AND ${LIVE_ENTRY})`;
/** Drop ticks that no longer fit, so the ledger line is free to tick again. */
const release = (biz: BizRow) =>
  run(`UPDATE bank_lines AS b SET entryId = NULL, lineN = NULL WHERE businessId = ? AND entryId IS NOT NULL AND NOT ${FITS}`, biz.id);

/** Ledger lines on the account not ticked by any (fitting) bank line. */
const FREE = `l.businessId = ? AND l.code = ? AND ${LIVE_ENTRY}
  AND NOT EXISTS (SELECT 1 FROM bank_lines b WHERE b.entryId = l.entryId AND b.lineN = l.n AND ${FITS})`;

// ---------- import ----------
export const importBody = z.object({
  account: code,
  lines: z.array(z.object({
    date, description: text(200), ref: optText(100),
    amount: z.number().int().min(-MAX_MONEY).max(MAX_MONEY).refine((n) => n !== 0, "must not be zero"),
  })).min(1).max(5000),
});
export function importLines(biz: BizRow, staff: StaffRow, b: z.infer<typeof importBody>, now = Date.now()): ImportResult {
  books(biz);
  const acc = bankAccount(biz, b.account).code;
  const seen = new Map<string, number>();
  let added = 0;
  for (const l of b.lines) {
    const triple = `${l.date}|${l.amount}|${l.description}`, nth = (seen.get(triple) ?? 0) + 1;
    seen.set(triple, nth);
    const r = run(`INSERT INTO bank_lines (id, businessId, account, date, description, amount, ref, fingerprint, staffId, importedAt) VALUES (?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT (businessId, account, fingerprint) DO NOTHING`, randomUUID(), biz.id, acc, l.date, l.description, l.amount, l.ref ?? null, `${triple}|${nth}`, staff.id, now);
    added += Number(r.changes);
  }
  return { added, skipped: b.lines.length - added, matched: autoMatch(biz, acc) };
}

/** Same signed amount, ledger date within ±3 days, not already ticked; closest date wins, then the earliest line. */
function autoMatch(biz: BizRow, acc: string): number {
  release(biz);
  let n = 0;
  for (const b of all<{ id: string; date: string; amount: number }>(
    "SELECT id, date, amount FROM bank_lines WHERE businessId = ? AND account = ? AND entryId IS NULL AND ignored = 0 ORDER BY date, rowid", biz.id, acc)) {
    const hit = get<{ entryId: string; n: number }>(
      `SELECT l.entryId, l.n FROM entry_lines l JOIN entries e ON e.id = l.entryId
       WHERE ${FREE} AND l.amount = ? AND e.date BETWEEN ? AND ?
       ORDER BY abs(julianday(e.date) - julianday(?)), e.date, e.createdAt, e.rowid, l.n LIMIT 1`,
      biz.id, acc, b.amount, addDays(b.date, -MATCH_DAYS), addDays(b.date, MATCH_DAYS), b.date);
    if (hit) { run("UPDATE bank_lines SET entryId = ?, lineN = ? WHERE id = ?", hit.entryId, hit.n, b.id); n++; }
  }
  return n;
}

// ---------- one line ----------
export const lineBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("match"), entryId: id, n: z.number().int().min(0).max(1000) }),
  z.object({ action: z.literal("unmatch") }),
  z.object({ action: z.literal("ignore") }),
  z.object({ action: z.literal("restore") }),
  z.object({ action: z.literal("post"), entryId: id, code, memo: text(200), vat: z.boolean().default(false) }),
]);
interface Row { id: string; account: string; date: string; description: string; amount: number; ref: string | null; entryId: string | null; lineN: number | null; ignored: number }
const lineRow = (biz: BizRow, lineId: string) => {
  const r = get<Row>("SELECT * FROM bank_lines WHERE id = ? AND businessId = ?", lineId, biz.id);
  if (!r) throw notFound("Bank line");
  return r;
};
const alreadyMatched = () => conflict("already_matched", "This line is already ticked; untick it first");

export function actOnLine(biz: BizRow, staff: StaffRow, lineId: string, b: z.infer<typeof lineBody>, now = Date.now()): { line: BankLine; created: boolean } {
  books(biz);
  release(biz);
  const r = lineRow(biz, lineId);
  let created = false;
  switch (b.action) {
    case "match": {
      if (r.entryId === b.entryId && r.lineN === b.n) break;
      if (r.entryId) throw alreadyMatched();
      if (r.ignored) throw unprocessable("This line is ignored; bring it back first");
      const l = get<{ code: string; amount: number; live: number; taken: number }>(
        `SELECT l.code, l.amount, ${LIVE_ENTRY} AS live, EXISTS (SELECT 1 FROM bank_lines b WHERE b.entryId = l.entryId AND b.lineN = l.n) AS taken
         FROM entry_lines l JOIN entries e ON e.id = l.entryId WHERE l.entryId = ? AND l.n = ? AND l.businessId = ?`, b.entryId, b.n, biz.id);
      if (!l) throw notFound("Ledger line");
      if (l.code !== r.account) throw unprocessable("That line is on a different account");
      if (!l.live) throw unprocessable("That entry has been reversed");
      if (l.amount !== r.amount) throw unprocessable("The amounts differ");
      if (l.taken) throw conflict("already_matched", "That ledger line is already ticked against another statement line");
      run("UPDATE bank_lines SET entryId = ?, lineN = ? WHERE id = ?", b.entryId, b.n, r.id);
      break;
    }
    case "unmatch": run("UPDATE bank_lines SET entryId = NULL, lineN = NULL WHERE id = ?", r.id); break;
    case "ignore":
      if (r.entryId) throw alreadyMatched();
      run("UPDATE bank_lines SET ignored = 1 WHERE id = ?", r.id); break;
    case "restore": run("UPDATE bank_lines SET ignored = 0 WHERE id = ?", r.id); break;
    case "post": {
      if (r.entryId === b.entryId) break;                         // replay
      if (r.entryId) throw alreadyMatched();
      if (r.ignored) throw unprocessable("This line is ignored; bring it back first");
      const res = postMoney(biz, staff, {
        id: b.entryId, kind: r.amount > 0 ? "in" : "out", date: r.date, account: r.account, code: b.code, amount: Math.abs(r.amount), memo: b.memo, vat: b.vat, fee: 0, stock: [],
      }, now);
      if (!res.created) throw conflict("id_conflict", "Entry id already in use");
      const n = get<{ n: number }>("SELECT n FROM entry_lines WHERE entryId = ? AND code = ? AND amount = ?", b.entryId, r.account, r.amount)!.n;
      run("UPDATE bank_lines SET entryId = ?, lineN = ? WHERE id = ?", b.entryId, n, r.id);
      created = true;
      break;
    }
  }
  return { line: oneLine(biz, r.id), created };
}

// ---------- view ----------
const SEL = `SELECT b.id, b.date, b.description, b.amount, b.ref, b.ignored, b.entryId, b.lineN,
  CASE WHEN b.entryId IS NOT NULL AND ${FITS} THEN 1 ELSE 0 END AS fits, e.date AS eDate, e.ref AS eRef, e.memo AS eMemo
  FROM bank_lines b LEFT JOIN entries e ON e.id = b.entryId`;
type ViewRow = Omit<Row, "account"> & { fits: number; eDate: string | null; eRef: string | null; eMemo: string | null };
const statusOf = (r: ViewRow): BankStatus => (r.fits ? "matched" : r.ignored ? "ignored" : "unmatched");
const toLine = (r: ViewRow): BankLine => ({
  id: r.id, date: r.date, description: r.description, amount: r.amount, ...(r.ref ? { ref: r.ref } : {}), status: statusOf(r),
  ...(r.fits ? { match: { entryId: r.entryId!, n: r.lineN!, date: r.eDate!, ref: r.eRef!, memo: r.eMemo! } } : {}),
});
const oneLine = (biz: BizRow, lineId: string) => toLine(get<ViewRow>(`${SEL} WHERE b.id = ? AND b.businessId = ?`, lineId, biz.id)!);

export function bankView(biz: BizRow, acc?: string): BankView {
  books(biz);
  const money = accounts(biz.id).filter((a) => a.line === "CASH" && a.active);
  const a = bankAccount(biz, acc ?? money.find((x) => x.code === "1000")?.code ?? money[0]?.code ?? "1000").code;
  const counts = { unmatched: 0, matched: 0, ignored: 0 };
  for (const r of all<ViewRow>(`${SEL} WHERE b.businessId = ? AND b.account = ?`, biz.id, a)) counts[statusOf(r)]++;
  const range = get<{ lo: string | null; hi: string | null; s: number }>("SELECT MIN(date) lo, MAX(date) hi, COALESCE(SUM(amount), 0) s FROM bank_lines WHERE businessId = ? AND account = ?", biz.id, a)!;
  return {
    account: a, accounts: money.map((x) => ({ code: x.code, name: x.name })),
    lines: all<ViewRow>(`${SEL} WHERE b.businessId = ? AND b.account = ? ORDER BY b.date DESC, b.rowid DESC LIMIT 1000`, biz.id, a).map(toLine),
    counts, statementBalance: range.s, ledgerBalance: balanceOf(biz.id, a),
    unmatchedLedger: range.lo ? all<LedgerLine>(
      `SELECT l.entryId, l.n, e.date, e.ref, e.memo, l.amount FROM entry_lines l JOIN entries e ON e.id = l.entryId
       WHERE ${FREE} AND e.date BETWEEN ? AND ? ORDER BY e.date DESC, e.createdAt DESC, e.rowid DESC, l.n LIMIT 500`, biz.id, a, range.lo, range.hi) : [],
  };
}
