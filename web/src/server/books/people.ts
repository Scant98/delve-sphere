// Employees, absences and payroll. Call write functions inside tx().
import { z } from "zod";
import { ABSENCE_KINDS, type Absence, type Employee, type PayrollCharges, type PayrollTotals, type PayrollView, type Payslip, type PeopleView } from "../../lib/books.ts";
import { STATUTORY, payslip } from "../../lib/payroll.ts";
import { all, bool, get, run } from "../db.ts";
import { conflict, id, money, notFound, optText, text, unprocessable } from "../http.ts";
import type { BizRow, StaffRow } from "../auth.ts";
import { A, moneyAccount } from "./chart.ts";
import { addDays, balanceOf, books, date, month, monthEnd, monthOf, monthStart, owned, postEntry, postingDate, replay, today } from "./ledger.ts";

// ---------- shared by the month-end modules ----------
/** A month the books cover, up to the current one; the current month when none is given. */
export function bookMonth(biz: BizRow, m: string | undefined, now: number): string {
  const first = monthOf(books(biz).booksFrom), cur = monthOf(today(now));
  if (!m) return cur;
  if (m < first) throw unprocessable(`The books start in ${first}`);
  if (m > cur) throw unprocessable(`${m} has not started yet`);
  return m;
}

// ---------- employees ----------
export const employeeBody = z.object({
  name: text(80), job: optText(80), phone: optText(30), tin: optText(30), nssfNo: optText(30), payTo: optText(120), salary: money,
  paye: z.boolean(), nssf: z.boolean(), startedOn: date, leftOn: date.nullish(),
  staffId: id.nullish(),   // left out = keep the link as it is; null = no till login
});
interface EmployeeRow { id: string; name: string; job: string | null; email: string | null; phone: string | null; tin: string | null; nssfNo: string | null; payTo: string | null; salary: number; paye: number; nssf: number; startedOn: string; leftOn: string | null; staffId: string | null }
const toEmployee = (r: EmployeeRow): Employee => ({
  id: r.id, name: r.name, salary: r.salary, paye: bool(r.paye), nssf: bool(r.nssf), startedOn: r.startedOn,
  ...(r.email ? { email: r.email } : {}), ...(r.job ? { job: r.job } : {}), ...(r.phone ? { phone: r.phone } : {}), ...(r.tin ? { tin: r.tin } : {}),
  ...(r.nssfNo ? { nssfNo: r.nssfNo } : {}), ...(r.payTo ? { payTo: r.payTo } : {}), ...(r.leftOn ? { leftOn: r.leftOn } : {}),
  ...(r.staffId ? { staffId: r.staffId } : {}),
});
const employees = (businessId: string) => all<EmployeeRow>("SELECT * FROM employees WHERE businessId = ? ORDER BY name, id", businessId);

/** A new salary applies from the next month paid: payslips already made keep their own figures. */
export function putEmployee(biz: BizRow, employeeId: string, b: z.infer<typeof employeeBody>) {
  books(biz);
  const ex = owned("employees", employeeId, biz);
  if (b.leftOn && b.leftOn < b.startedOn) throw unprocessable("Someone cannot leave before they started");
  if (b.staffId) {
    if (!get("SELECT 1 FROM staff WHERE id = ? AND businessId = ? AND active = 1", b.staffId, biz.id)) throw unprocessable("No such till login");
    const other = get<{ name: string }>("SELECT name FROM employees WHERE staffId = ? AND id <> ?", b.staffId, employeeId);
    if (other) throw conflict("staff_linked", `That till login is already linked to ${other.name}`);
  }
  const v = [b.name, b.job ?? null, b.phone ?? null, b.tin ?? null, b.nssfNo ?? null, b.payTo ?? null, b.salary, b.paye ? 1 : 0, b.nssf ? 1 : 0, b.startedOn, b.leftOn ?? null];
  if (ex) run("UPDATE employees SET name = ?, job = ?, phone = ?, tin = ?, nssfNo = ?, payTo = ?, salary = ?, paye = ?, nssf = ?, startedOn = ?, leftOn = ? WHERE id = ? AND businessId = ?", ...v, employeeId, biz.id);
  else run("INSERT INTO employees (name, job, phone, tin, nssfNo, payTo, salary, paye, nssf, startedOn, leftOn, id, businessId) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)", ...v, employeeId, biz.id);
  if (b.staffId !== undefined) run("UPDATE employees SET staffId = ? WHERE id = ? AND businessId = ?", b.staffId, employeeId, biz.id);
  return { view: toEmployee(get<EmployeeRow>("SELECT * FROM employees WHERE id = ? AND businessId = ?", employeeId, biz.id)!), created: !ex };
}

// ---------- absences ----------
export const absenceBody = z.object({ employeeId: id, fromDate: date, toDate: date, kind: z.enum(ABSENCE_KINDS), paid: z.boolean(), note: optText(200) })
  .refine((b) => b.kind !== "unpaid" || !b.paid, { path: ["paid"], message: "unpaid leave cannot be paid" });
interface AbsenceRow { id: string; employeeId: string; fromDate: string; toDate: string; kind: Absence["kind"]; paid: number; note: string | null }
const toAbsence = (r: AbsenceRow): Absence =>
  ({ id: r.id, employeeId: r.employeeId, fromDate: r.fromDate, toDate: r.toDate, kind: r.kind, paid: bool(r.paid), ...(r.note ? { note: r.note } : {}) });
const absence = (biz: BizRow, absenceId: string) => get<AbsenceRow>("SELECT * FROM absences WHERE id = ? AND businessId = ?", absenceId, biz.id);
/** An unpaid absence has already set the pay of every month that has been paid. */
function notYetPaid(a: { employeeId: string; fromDate: string; toDate: string; paid: number | boolean }) {
  if (bool(a.paid)) return;
  const p = get<{ month: string }>("SELECT month FROM payslips WHERE employeeId = ? AND month >= ? AND month <= ? LIMIT 1", a.employeeId, monthOf(a.fromDate), monthOf(a.toDate));
  if (p) throw conflict("already_paid", `${p.month} has already been paid; reverse that payroll to change unpaid days in it`);
}
export function putAbsence(biz: BizRow, absenceId: string, b: z.infer<typeof absenceBody>) {
  books(biz);
  owned("absences", absenceId, biz);
  const ex = absence(biz, absenceId);
  if (ex && get("SELECT 1 FROM leave_requests WHERE businessId = ? AND absenceId = ?", biz.id, absenceId))
    throw conflict("approved_leave", "This absence comes from approved leave. Delete it to cancel the approval before recording a correction.");
  if (b.toDate < b.fromDate) throw unprocessable("The last day is before the first");
  if (addDays(b.fromDate, 365) < b.toDate) throw unprocessable("An absence is at most 366 days");
  if (!get("SELECT 1 FROM employees WHERE id = ? AND businessId = ?", b.employeeId, biz.id)) throw unprocessable("No such employee");
  if (!ex || ex.employeeId !== b.employeeId || ex.fromDate !== b.fromDate || ex.toDate !== b.toDate || bool(ex.paid) !== b.paid) {
    if (ex) notYetPaid(ex);
    notYetPaid(b);
  }
  const v = [b.employeeId, b.fromDate, b.toDate, b.kind, b.paid ? 1 : 0, b.note ?? null];
  if (ex) run("UPDATE absences SET employeeId = ?, fromDate = ?, toDate = ?, kind = ?, paid = ?, note = ? WHERE id = ? AND businessId = ?", ...v, absenceId, biz.id);
  else run("INSERT INTO absences (employeeId, fromDate, toDate, kind, paid, note, id, businessId) VALUES (?,?,?,?,?,?,?,?)", ...v, absenceId, biz.id);
  return { view: toAbsence(absence(biz, absenceId)!), created: !ex };
}
export function deleteAbsence(biz: BizRow, absenceId: string) {
  books(biz);
  const a = absence(biz, absenceId);
  if (!a) throw notFound("Absence");
  notYetPaid(a);
  run("DELETE FROM absences WHERE id = ? AND businessId = ?", absenceId, biz.id);
}

export function people(biz: BizRow, now = Date.now()): PeopleView {
  const b = books(biz), t = today(now), list = employees(biz.id);
  return {
    employees: list.map(toEmployee),
    absences: all<AbsenceRow>("SELECT * FROM absences WHERE businessId = ? ORDER BY fromDate DESC, id LIMIT 1000", biz.id).map(toAbsence),
    monthlySalaries: list.filter((e) => e.startedOn <= t && (!e.leftOn || e.leftOn >= t)).reduce((s, e) => s + e.salary, 0),
    payroll: JSON.parse(b.payrollCharges),
  };
}

// ---------- payroll ----------
/** Calendar days of the month that carry no pay: unpaid absence, or not employed. Each day counts once. */
function unpaidDays(e: EmployeeRow, first: string, last: string, off: { fromDate: string; toDate: string }[]): number {
  let n = 0;
  for (let d = first; d <= last; d = addDays(d, 1))
    if (d < e.startedOn || (e.leftOn && d > e.leftOn) || off.some((a) => a.fromDate <= d && d <= a.toDate)) n++;
  return n;
}
/** Everyone employed on at least one day of the month, who has been paid, and a way to work out a payslip for the rest. */
function monthPay(biz: BizRow, m: string) {
  const charges = JSON.parse(books(biz).payrollCharges) as PayrollCharges;
  const first = monthStart(m), last = monthEnd(m), daysInMonth = Number(last.slice(8));
  const staff = employees(biz.id).filter((e) => e.startedOn <= last && (!e.leftOn || e.leftOn >= first));
  const sdlApplies = charges.sdl && staff.length >= STATUTORY.sdlHeadcount;
  const paid = new Set(all<{ employeeId: string }>("SELECT employeeId FROM payslips WHERE businessId = ? AND month = ?", biz.id, m).map((p) => p.employeeId));
  const off = Map.groupBy(all<AbsenceRow>("SELECT * FROM absences WHERE businessId = ? AND paid = 0 AND fromDate <= ? AND toDate >= ?", biz.id, last, first), (a) => a.employeeId);
  const slip = ({ e, days }: { e: EmployeeRow; days: number }, x: { bonus?: number; advance?: number } = {}): Payslip => ({
    employeeId: e.id, name: e.name, month: m,
    ...payslip({ salary: e.salary, unpaidDays: days, daysInMonth, bonus: x.bonus, advance: x.advance, paye: charges.paye && bool(e.paye), nssf: charges.nssf && bool(e.nssf), wcf: charges.wcf, sdl: sdlApplies }),
  });
  // Someone with nothing to pay this month (no salary, or unpaid throughout) is not due.
  const due = staff.filter((e) => !paid.has(e.id)).map((e) => ({ e, days: unpaidDays(e, first, last, off.get(e.id) ?? []) })).filter((d) => slip(d).gross > 0);
  return { charges, headcount: staff.length, sdlApplies, due, slip };
}
/** People with pay due for the month, and whether employer charges are expected on it (month-end checks). */
export function payrollState(biz: BizRow, m: string) {
  const p = monthPay(biz, m);
  return { due: p.due.map((d) => p.slip(d)), employerCharges: p.charges.nssf || p.charges.wcf || p.sdlApplies };
}
const SUMS = ["gross", "nssfEmployee", "taxable", "paye", "advance", "net", "nssfEmployer", "wcf", "sdl"] as const;
function totals(slips: Payslip[]): PayrollTotals {
  const t = Object.fromEntries(SUMS.map((k) => [k, slips.reduce((s, p) => s + p[k], 0)])) as Record<(typeof SUMS)[number], number>;
  return { ...t, employerCost: t.gross + t.nssfEmployer + t.wcf + t.sdl };
}

export function payroll(biz: BizRow, wanted?: string, now = Date.now()): PayrollView {
  const m = bookMonth(biz, wanted, now), p = monthPay(biz, m);
  const due = p.due.map((d) => p.slip(d));
  const paid = all<Payslip & { runId: string; entryId: string }>(
    `SELECT s.employeeId, e.name, s.month, s.salary, s.unpaidDays, s.cut, s.bonus, s.gross, s.nssfEmployee, s.taxable, s.paye, s.advance, s.net, s.nssfEmployer, s.wcf, s.sdl, s.runId, r.entryId
     FROM payslips s JOIN employees e ON e.id = s.employeeId JOIN payroll_runs r ON r.id = s.runId WHERE s.businessId = ? AND s.month = ? ORDER BY e.name, e.id`, biz.id, m).map((r) => ({ ...r }));
  const owed = (code: string) => 0 - balanceOf(biz.id, code);
  return {
    month: m, headcount: p.headcount, sdlApplies: p.sdlApplies, due, dueTotals: totals(due), paid, paidTotals: totals(paid),
    owed: { paye: owed(A.PAYE), nssf: owed(A.NSSF), wcf: owed(A.WCF), sdl: owed(A.SDL), advances: balanceOf(biz.id, A.ADVANCES) },
  };
}

export const payrollBody = z.object({
  id, month, account: z.string().max(10),
  adjust: z.array(z.object({ employeeId: id, bonus: money.optional(), advance: money.optional() })).max(500).default([])
    .refine((a) => new Set(a.map((x) => x.employeeId)).size === a.length, "the same person twice"),
});
/** Pays everyone not yet paid for the month in one entry. */
export function runPayroll(biz: BizRow, staff: StaffRow, b: z.infer<typeof payrollBody>, now = Date.now()) {
  const ex = replay(biz, b.id, "payroll");
  if (ex) return { entry: ex, created: false };
  const m = bookMonth(biz, b.month, now), p = monthPay(biz, m);
  const adjust = new Map(b.adjust.map((a) => [a.employeeId, a]));
  if (b.adjust.some((a) => !p.due.some((d) => d.e.id === a.employeeId))) throw unprocessable("An adjustment is for someone who is not due pay this month");
  const slips = p.due.map((d) => p.slip(d, adjust.get(d.e.id))), short = slips.find((s) => s.net < 0);
  if (short) throw unprocessable(`${short.name}'s advance is more than their pay`);
  if (!slips.length) throw conflict("nothing_due", `Nobody is due pay for ${m}`);
  // SDL starts with the tenth person: if the month was part-paid without it, everyone has to be paid together.
  if (p.sdlApplies && get("SELECT 1 FROM payslips WHERE businessId = ? AND month = ? AND sdl = 0", biz.id, m)) throw conflict("sdl_changed", `SDL now applies to ${m}: reverse the payroll already run for it and pay everyone together`);
  const t = totals(slips);
  if (t.advance > Math.max(0, balanceOf(biz.id, A.ADVANCES))) throw unprocessable("More advances would be taken back than staff owe");
  moneyAccount(biz.id, b.account);
  const entry = postEntry(biz, staff, {
    id: b.id, date: postingDate(m, now), memo: `Payroll ${m}, ${slips.length} ${slips.length === 1 ? "person" : "people"}`, source: "payroll",
    lines: [
      { code: A.WAGES, amount: t.gross }, { code: A.NSSF_COST, amount: t.nssfEmployer }, { code: A.WCF_COST, amount: t.wcf }, { code: A.SDL_COST, amount: t.sdl },
      { code: A.PAYE, amount: -t.paye }, { code: A.NSSF, amount: -(t.nssfEmployee + t.nssfEmployer) }, { code: A.WCF, amount: -t.wcf }, { code: A.SDL, amount: -t.sdl },
      { code: A.ADVANCES, amount: -t.advance, note: "Advances recovered" }, { code: b.account, amount: -t.net, note: "Net pay" },
    ],
  }, now);
  run("INSERT INTO payroll_runs (id, businessId, month, account, entryId, createdAt) VALUES (?,?,?,?,?,?)", b.id, biz.id, m, b.account, entry.id, now);
  for (const s of slips)
    run("INSERT INTO payslips (employeeId, month, runId, businessId, salary, unpaidDays, cut, bonus, gross, nssfEmployee, taxable, paye, advance, net, nssfEmployer, wcf, sdl) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
      s.employeeId, m, b.id, biz.id, s.salary, s.unpaidDays, s.cut, s.bonus, s.gross, s.nssfEmployee, s.taxable, s.paye, s.advance, s.net, s.nssfEmployer, s.wcf, s.sdl);
  return { entry, created: true };
}
