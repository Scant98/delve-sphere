// Reversing an entry, and the register row behind it. Call inside tx().
import { z } from "zod";
import type { Source } from "../../lib/books.ts";
import { all, get, run } from "../db.ts";
import { conflict, id, text } from "../http.ts";
import type { BizRow, StaffRow } from "../auth.ts";
import { entry, isClosed, monthOf, postEntry, replay, today } from "./ledger.ts";
import { counted, removeMove, type MoveRow } from "./stock.ts";

export const reverseBody = z.object({ id, reason: text(200) });
const REGISTER: Source[] = ["bill", "bill_payment", "count", "stock", "payroll", "asset", "depreciation", "disposal", "vat"];

/** Undo the register row an entry stands behind. Throws 409 when something else still stands on it. */
function unwind(biz: BizRow, e: { id: string; source: Source }) {
  const has = (sql: string) => !!get(sql, e.id);
  const still = (why: string) => conflict("not_reversible", why);
  switch (e.source) {
    case "bill":
      if (has("SELECT 1 FROM bill_payments p JOIN bills b ON b.id = p.billId WHERE b.entryId = ?")) throw still("Reverse the payments on this bill first");
      run("DELETE FROM bills WHERE entryId = ? AND businessId = ?", e.id, biz.id); break;
    case "bill_payment": run("DELETE FROM bill_payments WHERE entryId = ? AND businessId = ?", e.id, biz.id); break;
    case "count":
      if (has("SELECT 1 FROM money_counts c JOIN money_counts x ON x.businessId = c.businessId AND x.account = c.account AND (x.date, x.rowid) > (c.date, c.rowid) WHERE c.entryId = ?")) throw still("This account has been counted again since; count it once more instead");
      run("DELETE FROM money_counts WHERE entryId = ? AND businessId = ?", e.id, biz.id); break;
    case "stock":
      if (has("SELECT 1 FROM stock_counts c JOIN stock_counts x ON x.businessId = c.businessId AND (x.date, x.rowid) > (c.date, c.rowid) WHERE c.entryId = ?")) throw still("Stock has been counted again since; count it once more instead");
      run("DELETE FROM stock_counts WHERE entryId = ? AND businessId = ?", e.id, biz.id);
      run("DELETE FROM stock_moves WHERE entryId = ? AND businessId = ?", e.id, biz.id); break;
    case "payroll": run("DELETE FROM payroll_runs WHERE entryId = ? AND businessId = ?", e.id, biz.id); break;   // payslips cascade
    case "asset":
      if (has("SELECT 1 FROM assets a WHERE a.entryId = ? AND (a.disposedOn IS NOT NULL OR EXISTS (SELECT 1 FROM depreciations WHERE assetId = a.id))")) throw still("This asset has been depreciated or disposed of; reverse that first");
      run("DELETE FROM assets WHERE entryId = ? AND businessId = ?", e.id, biz.id); break;
    case "depreciation":
      if (has("SELECT 1 FROM depreciations d JOIN assets a ON a.id = d.assetId WHERE d.entryId = ? AND a.disposedOn IS NOT NULL")) throw still("An asset in this charge has since been disposed of; reverse the disposal first");
      if (has("SELECT 1 FROM depreciations d WHERE d.entryId = ? AND EXISTS (SELECT 1 FROM depreciations x WHERE x.assetId = d.assetId AND x.month > d.month)")) throw still("A later month has been charged; reverse it first");
      run("DELETE FROM depreciations WHERE entryId = ?", e.id); break;
    case "disposal": run("UPDATE assets SET disposedOn = NULL, proceeds = NULL, disposalEntryId = NULL WHERE disposalEntryId = ? AND businessId = ?", e.id, biz.id); break;
    case "vat":
      if (has("SELECT 1 FROM vat_returns v WHERE v.entryId = ? AND EXISTS (SELECT 1 FROM vat_returns x WHERE x.businessId = v.businessId AND x.month > v.month)")) throw still("A later VAT return has been declared; reverse it first");
      run("DELETE FROM vat_returns WHERE entryId = ? AND businessId = ?", e.id, biz.id); break;
    default: break;
  }
  // Goods that came with a purchase go back, unless a count has since settled what is there: then only the money is undone.
  for (const m of all<MoveRow>("SELECT rowid AS n, * FROM stock_moves WHERE entryId = ? AND businessId = ? ORDER BY rowid DESC", e.id, biz.id))
    if (counted(biz, m)) run("UPDATE stock_moves SET entryId = NULL WHERE id = ?", m.id); else removeMove(biz, m);
}

export function reverse(biz: BizRow, staff: StaffRow, entryId: string, b: z.infer<typeof reverseBody>, now = Date.now()) {
  const o = entry(biz, entryId), ex = replay(biz, b.id, "reversal");
  if (ex) {
    if (ex.reversalOf !== o.id) throw conflict("id_conflict", "Entry id already in use");
    return { entry: ex, created: false };
  }
  if (o.source === "sales") throw conflict("not_reversible", "Sales come from the till and cannot be reversed here");
  if (o.source === "opening") throw conflict("not_reversible", "Change opening balances in the books' set-up");
  if (o.source === "reversal" || o.reversedBy) throw conflict("not_reversible", "This entry is a reversal or has already been reversed");
  const closed = isClosed(biz.id, o.date);
  if (closed && (REGISTER.includes(o.source) || get("SELECT 1 FROM stock_moves WHERE entryId = ?", o.id))) throw conflict("month_closed", `${monthOf(o.date)} is closed; reopen it to reverse this`);
  unwind(biz, o);
  return {
    entry: postEntry(biz, staff, {
      id: b.id, date: closed ? today(now) : o.date, memo: `Reversal of ${o.ref}: ${b.reason}`, source: "reversal", reversalOf: o.id,
      lines: o.lines.map((l) => ({ code: l.code, amount: -l.amount, note: l.note })),
    }, now), created: true,
  };
}
