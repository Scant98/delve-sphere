// Suppliers, their bills and paying them. Call write functions inside tx().
import { z } from "zod";
import type { Bill, Supplier, SuppliersView } from "../../lib/books.ts";
import { vatOf } from "../../lib/money.ts";
import { all, bool, get, run } from "../db.ts";
import { conflict, id, notFound, optText, text, unprocessable } from "../http.ts";
import { DAY, eatDateToMs } from "../time.ts";
import type { BizRow, StaffRow } from "../auth.ts";
import { A, account, accounts, isCostClass, moneyAccount, type AccountRow } from "./chart.ts";
import { amount, balanceOf, books, closedThrough, date, owned, postEntry, today } from "./ledger.ts";
import { claimRate, isCost } from "./money.ts";
import { receiveParts, stockParts } from "./stock.ts";

interface SupplierRow { id: string; name: string; phone: string | null; tin: string | null; active: number }
const PREPAID = "1210";
const canBill = (a: AccountRow) => bool(a.active) && (a.code === PREPAID || isCost(a) || isCostClass(a));

export const supplierBody = z.object({ name: text(100), phone: optText(40), tin: optText(40), active: z.boolean().optional() });
export function putSupplier(biz: BizRow, supplierId: string, b: z.infer<typeof supplierBody>, now = Date.now()): { view: Supplier; created: boolean } {
  books(biz);
  const ex = owned("suppliers", supplierId, biz), active = b.active === undefined ? null : b.active ? 1 : 0;
  if (ex) run("UPDATE suppliers SET name = ?, phone = ?, tin = ?, active = COALESCE(?, active) WHERE id = ?", b.name, b.phone ?? null, b.tin ?? null, active, supplierId);
  else run("INSERT INTO suppliers (id, businessId, name, phone, tin, active) VALUES (?,?,?,?,?,?)", supplierId, biz.id, b.name, b.phone ?? null, b.tin ?? null, active ?? 1);
  return { view: toSupplier(get<SupplierRow>("SELECT * FROM suppliers WHERE id = ?", supplierId)!, bills(biz, "supplierId = ? AND paid < amount", supplierId), today(now)), created: !ex };
}

// ---------- bills ----------
export const billBody = z.object({
  id, supplierId: id, number: text(40), date, dueDate: date.nullish(), amount, code: z.string().max(10), vat: z.boolean().default(false),
  opening: z.boolean().default(false), memo: optText(200), stock: stockParts,
});
export function postBill(biz: BizRow, staff: StaffRow, b: z.infer<typeof billBody>, now = Date.now()) {
  if (owned("bills", b.id, biz)) return { bill: bill(biz, b.id), created: false };
  const { booksFrom } = books(biz);
  const s = get<SupplierRow>("SELECT * FROM suppliers WHERE id = ? AND businessId = ?", b.supplierId, biz.id), a = account(biz.id, b.code);
  if (!s) throw notFound("Supplier");
  if (!s.active) throw unprocessable(`${s.name} is no longer in use`);
  if (!a || !canBill(a)) throw unprocessable(`A bill cannot be charged to ${b.code}`);
  if (b.dueDate && b.dueDate < b.date) throw unprocessable("A bill cannot be due before its date");
  if (get("SELECT 1 FROM bills WHERE supplierId = ? AND lower(number) = lower(?)", s.id, b.number)) throw conflict("duplicate_bill", `Bill ${b.number} from ${s.name} is already entered`);
  const rate = claimRate(biz, b.vat), vat = vatOf(b.amount, rate);
  if (b.opening) {
    if (b.vat || b.stock.length) throw unprocessable("An opening bill has no VAT or goods; they are in the opening balances");
    if (b.date >= booksFrom) throw unprocessable(`An opening bill is dated before the books start on ${booksFrom}`);
  } else {
    postEntry(biz, staff, {
      id: b.id, date: b.date, memo: `Bill ${b.number}, ${s.name}${b.memo ? `: ${b.memo}` : ""}`, source: "bill",
      lines: [{ code: a.code, amount: b.amount - vat }, { code: A.VAT_IN, amount: vat }, { code: A.SUPPLIERS, amount: -b.amount }],
    }, now);
    receiveParts(biz, staff, b.id, b.date, b.stock, b.amount, rate, now);
  }
  run("INSERT INTO bills (id, businessId, supplierId, number, date, dueDate, amount, vat, code, memo, entryId, createdAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    b.id, biz.id, s.id, b.number, b.date, b.dueDate ?? null, b.amount, vat, a.code, b.memo ?? null, b.opening ? null : b.id, now);
  return { bill: bill(biz, b.id), created: true };
}
/** Opening bills only: everything else is undone by reversing its entry. */
export function deleteBill(biz: BizRow, billId: string) {
  const b = bill(biz, billId);
  if (!b.opening) throw conflict("not_reversible", "Reverse the bill's entry instead");
  if (b.payments.length) throw conflict("not_reversible", "Reverse the payments on this bill first");
  if (closedThrough(biz.id)) throw conflict("month_closed", "A month has been closed with this bill in it");
  run("DELETE FROM bills WHERE id = ?", billId);
}

export const paymentBody = z.object({ id, date, account: z.string().max(10), amount });
export function payBill(biz: BizRow, staff: StaffRow, billId: string, b: z.infer<typeof paymentBody>, now = Date.now()) {
  if (owned("bill_payments", b.id, biz)) {
    if (get<{ billId: string }>("SELECT billId FROM bill_payments WHERE id = ?", b.id)!.billId !== billId) throw conflict("id_conflict", "Payment id already in use");
    return { bill: bill(biz, billId), created: false };
  }
  const x = bill(biz, billId), from = moneyAccount(biz.id, b.account);
  if (b.date < x.date) throw unprocessable("A bill cannot be paid before its date");
  if (b.amount > x.owed) throw conflict("overpay", `Only ${x.owed} is owed on this bill`);
  postEntry(biz, staff, {
    id: b.id, date: b.date, memo: `Paid ${x.supplierName}, bill ${x.number}`, source: "bill_payment",
    lines: [{ code: A.SUPPLIERS, amount: b.amount }, { code: from.code, amount: -b.amount }],
  }, now);
  run("INSERT INTO bill_payments (id, businessId, billId, date, account, amount, entryId) VALUES (?,?,?,?,?,?,?)", b.id, biz.id, x.id, b.date, from.code, b.amount, b.id);
  return { bill: bill(biz, x.id), created: true };
}

// ---------- views ----------
interface BillRow { id: string; supplierId: string; supplierName: string; number: string; date: string; dueDate: string | null; amount: number; vat: number; code: string; codeName: string; memo: string | null; entryId: string | null; paid: number }
type PaymentRow = Bill["payments"][number] & { billId: string };
function bills(biz: BizRow, where: string, ...p: string[]): Bill[] {
  const rows = all<BillRow>(
    `SELECT * FROM (SELECT b.*, s.name supplierName, a.name codeName, COALESCE((SELECT SUM(amount) FROM bill_payments WHERE billId = b.id), 0) paid
       FROM bills b JOIN suppliers s ON s.id = b.supplierId JOIN accounts a ON a.businessId = b.businessId AND a.code = b.code WHERE b.businessId = ?)
     WHERE ${where} ORDER BY date DESC, createdAt DESC`, biz.id, ...p);
  const pays = Map.groupBy(all<PaymentRow>("SELECT billId, id, date, account, amount, entryId FROM bill_payments WHERE billId IN (SELECT value FROM json_each(?)) ORDER BY date, rowid", JSON.stringify(rows.map((r) => r.id))), (x) => x.billId);
  return rows.map((r) => ({
    id: r.id, supplierId: r.supplierId, supplierName: r.supplierName, number: r.number, date: r.date, ...(r.dueDate ? { dueDate: r.dueDate } : {}), amount: r.amount, vat: r.vat,
    code: r.code, codeName: r.codeName, ...(r.memo ? { memo: r.memo } : {}), opening: !r.entryId, ...(r.entryId ? { entryId: r.entryId } : {}), paid: r.paid, owed: r.amount - r.paid,
    payments: (pays.get(r.id) ?? []).map(({ id, date, account, amount, entryId }) => ({ id, date, account, amount, entryId })),
  }));
}
function bill(biz: BizRow, billId: string): Bill {
  const b = bills(biz, "id = ?", billId)[0];
  if (!b) throw notFound("Bill");
  return b;
}
function toSupplier(s: SupplierRow, unpaid: Bill[], day: string): Supplier {
  const mine = unpaid.filter((b) => b.supplierId === s.id), sum = (l: Bill[]) => l.reduce((t, b) => t + b.owed, 0);
  return { id: s.id, name: s.name, ...(s.phone ? { phone: s.phone } : {}), ...(s.tin ? { tin: s.tin } : {}), active: bool(s.active), owed: sum(mine), overdue: sum(mine.filter((b) => b.dueDate && b.dueDate < day)) };
}

export function suppliersView(biz: BizRow, now = Date.now()): SuppliersView {
  books(biz);
  const day = today(now), list = bills(biz, `paid < amount OR id IN (SELECT id FROM bills x WHERE businessId = ?
    AND amount <= (SELECT SUM(amount) FROM bill_payments WHERE billId = x.id) ORDER BY date DESC, createdAt DESC LIMIT 100)`, biz.id);
  const unpaid = list.filter((b) => b.owed > 0);
  const aging = { d30: 0, d60: 0, d90: 0, over: 0, total: 0 };
  for (const b of unpaid) {
    const days = (eatDateToMs(day) - eatDateToMs(b.date)) / DAY;
    aging[days <= 30 ? "d30" : days <= 60 ? "d60" : days <= 90 ? "d90" : "over"] += b.owed;
    aging.total += b.owed;
  }
  return {
    suppliers: all<SupplierRow>("SELECT * FROM suppliers WHERE businessId = ? ORDER BY name COLLATE NOCASE", biz.id).map((s) => toSupplier(s, unpaid, day)),
    bills: list, aging, ledger: -balanceOf(biz.id, A.SUPPLIERS) || 0, billCodes: accounts(biz.id).filter(canBill).map((a) => ({ code: a.code, name: a.name, line: a.line })),
  };
}
