import { randomUUID } from "node:crypto";
import { z } from "zod";
import { ABSENCE_KINDS, type Payslip } from "../lib/books.ts";
import { BACK_OFFICE } from "../lib/types.ts";
import type { Leave, MyWork, Schedule, Shift } from "../lib/work.ts";
import { claim } from "./platform.ts";
import { me } from "./attendance.ts";
import type { BizRow, StaffRow } from "./auth.ts";
import { addDays, date, monthOf, today } from "./books/ledger.ts";
import { absenceBody, payrollState, putAbsence } from "./books/people.ts";
import { all, get, run } from "./db.ts";
import { conflict, forbidden, id, notFound, optText, unprocessable } from "./http.ts";
import { DAY, eatDate, eatDateToMs } from "./time.ts";

type Person = MyWork["person"] & { id: string; startedOn: string; leftOn: string | null };
function linked(biz: BizRow, staff: StaffRow) {
  return get<Person>(`SELECT id,name,job,phone,email,startedOn,leftOn FROM employees
    WHERE businessId=? AND staffId=?`, biz.id, staff.id);
}
function requireLink(biz: BizRow, staff: StaffRow) {
  const person = linked(biz, staff);
  if (!person) throw conflict("not_linked", "Ask a manager to link your login in People & pay.");
  return person;
}
function checkDates(e: Pick<Person, "startedOn" | "leftOn">, from: string, to: string) {
  if (to < from || addDays(from, 365) < to) throw unprocessable("Choose between 1 and 366 days");
  if (from < e.startedOn || (e.leftOn && to > e.leftOn)) throw unprocessable("Outside employment dates");
}
function checkAbsences(biz: BizRow, employeeId: string, from: string, to: string) {
  if (get("SELECT 1 FROM absences WHERE businessId=? AND employeeId=? AND fromDate<=? AND toDate>=?", biz.id, employeeId, to, from))
    throw conflict("on_leave", "An absence already covers part of this period");
}

const shifts = (biz: BizRow, since: number, employeeId?: string) =>
  all<Shift>(`SELECT id,employeeId,startsAt,endsAt,note FROM shifts WHERE businessId=? AND endsAt>?
    ${employeeId ? "AND employeeId=?" : ""} ORDER BY startsAt,id`, biz.id, since, ...(employeeId ? [employeeId] : []));

function requests(biz: BizRow, employeeId?: string) {
  return all<Omit<Leave, "paid"> & { paid: number | null }>(
    `SELECT l.id,l.employeeId,l.fromDate,l.toDate,l.kind,l.note,l.createdAt,l.reply,l.decidedAt,a.paid,
      CASE WHEN l.status='approved' AND a.id IS NULL THEN 'cancelled' ELSE l.status END AS status
     FROM leave_requests l LEFT JOIN absences a ON a.businessId=l.businessId AND a.id=l.absenceId
     WHERE l.businessId=? ${employeeId ? "AND l.employeeId=?" : ""}
     ORDER BY l.status='pending' DESC,l.createdAt DESC,l.id`, biz.id, ...(employeeId ? [employeeId] : []))
    .map(r => ({ ...r, paid: r.paid === null ? null : !!r.paid }));
}

export function myWork(biz: BizRow, staff: StaffRow, now = Date.now()): MyWork | { linked: false; backOffice: boolean } {
  const e = linked(biz, staff), backOffice = BACK_OFFICE.includes(staff.role);
  if (!e) return { linked: false, backOffice };
  const day = today(now), month = monthOf(day);
  // Only stored slips count as payments. Reversal removes the run and cascades to its slips.
  const slips = all<Payslip & { paidAt: number }>(
    `SELECT s.employeeId,? AS name,s.month,s.salary,s.unpaidDays,s.cut,s.bonus,s.gross,s.nssfEmployee,
       s.taxable,s.paye,s.advance,s.net,s.nssfEmployer,s.wcf,s.sdl,r.createdAt AS paidAt
     FROM payslips s JOIN payroll_runs r ON r.id=s.runId AND r.businessId=s.businessId
     WHERE s.businessId=? AND s.employeeId=? ORDER BY s.month DESC`, e.name, biz.id, e.id);
  const status = slips.some(s => s.month === month) ? "paid"
    : payrollState(biz, month).due.some(s => s.employeeId === e.id) ? "pending" : "nothing_due";
  return {
    linked: true, backOffice, business: biz.name, today: day, status, slips,
    person: { name: e.name, job: e.job, phone: e.phone, email: e.email },
    attendance: me(biz, staff, now), shifts: shifts(biz, eatDateToMs(day), e.id), leave: requests(biz, e.id),
  };
}

export const contactBody = z.strictObject({
  phone: z.string().trim().max(30).regex(/^[+()0-9 .-]*$/, "Enter a phone number").nullable().optional(),
  email: z.union([z.email().max(254), z.literal("")]).nullable().optional(),
}).refine(b => b.phone !== undefined || b.email !== undefined, "Enter contact details");
export function editContact(biz: BizRow, staff: StaffRow, b: z.infer<typeof contactBody>) {
  const e = requireLink(biz, staff);
  const phone = b.phone === undefined ? e.phone : b.phone || null;
  const email = b.email === undefined ? e.email : b.email || null;
  run("UPDATE employees SET phone=?,email=? WHERE businessId=? AND id=? AND staffId=?", phone, email, biz.id, e.id, staff.id);
  return { phone, email };
}

export const leaveBody = z.strictObject({ fromDate: date, toDate: date, kind: z.enum(ABSENCE_KINDS), note: optText(200) });
export function requestLeave(biz: BizRow, staff: StaffRow, b: z.infer<typeof leaveBody>) {
  const e = requireLink(biz, staff);
  checkDates(e, b.fromDate, b.toDate);
  checkAbsences(biz, e.id, b.fromDate, b.toDate);
  if (get("SELECT 1 FROM leave_requests WHERE businessId=? AND employeeId=? AND status='pending' AND fromDate<=? AND toDate>=?", biz.id, e.id, b.toDate, b.fromDate))
    throw conflict("pending_leave", "You already requested leave for these dates");
  const requestId = randomUUID();
  run(`INSERT INTO leave_requests (id,businessId,employeeId,requestedBy,createdAt,fromDate,toDate,kind,note)
    VALUES (?,?,?,?,?,?,?,?,?)`, requestId, biz.id, e.id, staff.id, Date.now(), b.fromDate, b.toDate, b.kind, b.note ?? null);
  return { id: requestId, status: "pending" };
}

export function schedule(biz: BizRow, staff: StaffRow): Schedule {
  const people = all<Schedule["people"][number]>("SELECT id,name,staffId IS NOT NULL AS linked FROM employees WHERE businessId=? ORDER BY name,id", biz.id);
  const mine = new Set(all<{ id: string }>("SELECT id FROM leave_requests WHERE businessId=? AND requestedBy=?", biz.id, staff.id).map(r => r.id));
  const employee = linked(biz, staff);
  return { people, shifts: shifts(biz, eatDateToMs(today())), leave: requests(biz).map(r => ({ ...r, mine: mine.has(r.id) || r.employeeId === employee?.id })) };
}

const ms = z.number().int().min(946684800000).max(4102444800000);
export const shiftBody = z.strictObject({ employeeId: id, startsAt: ms, endsAt: ms, note: optText(200) });
export function putShift(biz: BizRow, staff: StaffRow, shiftId: string, b: z.infer<typeof shiftBody>) {
  const e = get<Pick<Person, "startedOn" | "leftOn">>("SELECT startedOn,leftOn FROM employees WHERE businessId=? AND id=?", biz.id, b.employeeId);
  if (!e) throw unprocessable("No such employee");
  if (b.endsAt <= eatDateToMs(today())) throw unprocessable("Use Attendance to enter past working hours");
  if (b.endsAt <= b.startsAt || b.endsAt - b.startsAt > DAY) throw unprocessable("A shift must last more than zero and at most 24 hours");
  const first = eatDate(b.startsAt), last = eatDate(b.endsAt - 1);
  checkDates(e, first, last);
  checkAbsences(biz, b.employeeId, first, last);
  if (get("SELECT 1 FROM shifts WHERE businessId=? AND employeeId=? AND id<>? AND startsAt<? AND endsAt>?", biz.id, b.employeeId, shiftId, b.endsAt, b.startsAt))
    throw conflict("overlap", "This person has an overlapping shift");
  const ex = get<{ businessId: string }>("SELECT businessId FROM shifts WHERE id=?", shiftId);
  if ((ex && ex.businessId !== biz.id) || !claim("shifts", shiftId, biz.id)) throw notFound("Shift");
  const values = [b.employeeId, b.startsAt, b.endsAt, b.note ?? null, staff.id, biz.id, shiftId];
  if (ex) run("UPDATE shifts SET employeeId=?,startsAt=?,endsAt=?,note=?,byStaffId=? WHERE businessId=? AND id=?", ...values);
  else run("INSERT INTO shifts (employeeId,startsAt,endsAt,note,byStaffId,businessId,id) VALUES (?,?,?,?,?,?,?)", ...values);
  return { created: !ex, shift: { id: shiftId, ...b } };
}
export function deleteShift(biz: BizRow, shiftId: string) {
  if (!run("DELETE FROM shifts WHERE businessId=? AND id=?", biz.id, shiftId).changes) throw notFound("Shift");
}

export const decisionBody = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("approved"), paid: z.boolean(), reply: optText(200) }),
  z.strictObject({ status: z.literal("declined"), reply: optText(200) }),
]);
export function decide(biz: BizRow, staff: StaffRow, requestId: string, b: z.infer<typeof decisionBody>) {
  const r = get<Leave & { requestedBy: string; staffId: string | null; startedOn: string; leftOn: string | null }>(
    `SELECT l.*,e.staffId,e.startedOn,e.leftOn FROM leave_requests l
     JOIN employees e ON e.id=l.employeeId AND e.businessId=l.businessId WHERE l.businessId=? AND l.id=?`, biz.id, requestId);
  if (!r) throw notFound("Leave request");
  if (r.requestedBy === staff.id || r.staffId === staff.id) throw forbidden("Another manager must review your leave");
  if (r.status !== "pending") throw conflict("decided", "This request has already been reviewed");
  let absenceId = null;
  if (b.status === "approved") {
    checkDates(r, r.fromDate, r.toDate);
    checkAbsences(biz, r.employeeId, r.fromDate, r.toDate);
    if (get("SELECT 1 FROM shifts WHERE businessId=? AND employeeId=? AND startsAt<? AND endsAt>?", biz.id, r.employeeId, eatDateToMs(r.toDate) + DAY, eatDateToMs(r.fromDate)))
      throw conflict("scheduled", "Reassign or remove the overlapping shift before approving leave");
    const absence = absenceBody.safeParse({ employeeId: r.employeeId, kind: r.kind, fromDate: r.fromDate, toDate: r.toDate, note: r.note, paid: b.paid });
    if (!absence.success) throw unprocessable(absence.error.issues[0].message);
    absenceId = randomUUID();
    putAbsence(biz, absenceId, absence.data);
  }
  run("UPDATE leave_requests SET status=?,decidedBy=?,decidedAt=?,reply=?,absenceId=? WHERE businessId=? AND id=?",
    b.status, staff.id, Date.now(), b.reply ?? null, absenceId, biz.id, requestId);
  return { status: b.status, absenceId };
}
