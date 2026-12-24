// HR attendance (SPEC §12): clock in/out by a till login linked to an employee, and the manager's view and corrections.
// Call write functions inside tx(). Attendance never touches pay: a missed day matters only once it is recorded as an absence.
import { z } from "zod";
import { MAX_ATTENDANCE_DAYS, MAX_SHIFT, type AttendanceMe, type AttendanceRecord, type AttendanceView, type ClockResult } from "../lib/attendance.ts";
import type { Absence } from "../lib/books.ts";
import { all, get, run } from "./db.ts";
import { conflict, id, notFound, optText, unprocessable } from "./http.ts";
import type { BizRow, StaffRow } from "./auth.ts";
import { DAY, eatDate, eatDateToMs } from "./time.ts";
import { date, monthEnd, monthStart, q } from "./books/ledger.ts";

interface Row { id: string; businessId: string; employeeId: string; date: string; inAt: number; outAt: number | null; note: string | null; source: "clock" | "manual" }
const toRecord = (r: Row): AttendanceRecord => ({
  id: r.id, employeeId: r.employeeId, date: r.date, inAt: r.inAt, source: r.source,
  ...(r.outAt != null ? { outAt: r.outAt } : {}), ...(r.note ? { note: r.note } : {}),
});
const record = (biz: BizRow, recordId: string) => get<Row>("SELECT * FROM attendance WHERE id = ? AND businessId = ?", recordId, biz.id);
const openOf = (employeeId: string) => get<Row>("SELECT * FROM attendance WHERE employeeId = ? AND outAt IS NULL", employeeId);
const linked = (biz: BizRow, staff: StaffRow) => get<{ id: string; name: string }>("SELECT id, name FROM employees WHERE businessId = ? AND staffId = ?", biz.id, staff.id);

// ---------- the caller's own ----------
export function me(biz: BizRow, staff: StaffRow, now = Date.now()): AttendanceMe {
  const e = linked(biz, staff);
  if (!e) return { linked: false, today: [] };
  const open = openOf(e.id);
  const today = all<Row>("SELECT * FROM attendance WHERE employeeId = ? AND date = ? ORDER BY inAt, id", e.id, eatDate(now)).map(toRecord);
  return { linked: true, name: e.name, ...(open ? { open: toRecord(open) } : {}), today };
}

export const clockBody = z.object({ id, action: z.enum(["in", "out"]) });
/** Clock-in is idempotent on id. Clock-out closes the open record at `now` (a forgotten one included: a manager corrects it). */
export function clock(biz: BizRow, staff: StaffRow, b: z.infer<typeof clockBody>, now = Date.now()): { result: ClockResult; created: boolean } {
  const e = linked(biz, staff);
  if (!e) throw conflict("not_linked", "This login is not linked to a person in People & pay. Ask a manager to link it.");
  const open = openOf(e.id);
  if (b.action === "in") {
    const ex = get<Row>("SELECT * FROM attendance WHERE id = ?", b.id);
    if (ex) {
      if (ex.businessId !== biz.id || ex.employeeId !== e.id) throw conflict("id_conflict", "Id already in use");
      return { result: { ...(open ? { open: toRecord(open) } : {}), record: toRecord(ex) }, created: false };
    }
    if (open) throw conflict("already_in", `${e.name} is already in, since ${eatDate(open.inAt)} ${new Date(open.inAt + 3 * 3600_000).toISOString().slice(11, 16)}`);
    run("INSERT INTO attendance (id, businessId, employeeId, date, inAt, outAt, note, source, byStaffId, createdAt, updatedAt) VALUES (?,?,?,?,?,NULL,NULL,'clock',?,?,?)",
      b.id, biz.id, e.id, eatDate(now), now, staff.id, now, now);
    const r = toRecord(record(biz, b.id)!);
    return { result: { open: r, record: r }, created: true };
  }
  if (!open) throw conflict("not_in", `${e.name} is not clocked in`);
  run("UPDATE attendance SET outAt = ?, updatedAt = ? WHERE id = ?", Math.max(now, open.inAt + 1), now, open.id);
  return { result: { record: toRecord(record(biz, open.id)!) }, created: false };
}

// ---------- the manager's view ----------
export function view(biz: BizRow, p: URLSearchParams, now = Date.now()): AttendanceView {
  const m = eatDate(now).slice(0, 7);
  const from = q(p, "from", date) ?? monthStart(m), to = q(p, "to", date) ?? monthEnd(m);
  if (to < from) throw unprocessable("to is before from");
  if ((eatDateToMs(to) - eatDateToMs(from)) / DAY + 1 > MAX_ATTENDANCE_DAYS) throw unprocessable(`At most ${MAX_ATTENDANCE_DAYS} days at a time`);
  const rows = all<Row>("SELECT * FROM attendance WHERE businessId = ? AND date >= ? AND date <= ? ORDER BY date, inAt, id", biz.id, from, to);
  const open = new Map(all<Row>("SELECT * FROM attendance WHERE businessId = ? AND outAt IS NULL", biz.id).map((r) => [r.employeeId, r.inAt]));
  const withRecords = new Set(rows.map((r) => r.employeeId));
  const emps = all<{ id: string; name: string; job: string | null; staffId: string | null; startedOn: string; leftOn: string | null }>(
    "SELECT id, name, job, staffId, startedOn, leftOn FROM employees WHERE businessId = ? ORDER BY name, id", biz.id,
  ).filter((e) => withRecords.has(e.id) || open.has(e.id) || (e.startedOn <= to && (!e.leftOn || e.leftOn >= from)));
  const people = emps.map((e) => {
    const mine = rows.filter((r) => r.employeeId === e.id);
    const o = open.get(e.id);
    return {
      employeeId: e.id, name: e.name, ...(e.job ? { job: e.job } : {}), ...(e.staffId ? { staffId: e.staffId } : {}),
      // An open shift counts up to now.
      hours: mine.reduce((s, r) => s + Math.max(0, (r.outAt ?? now) - r.inAt), 0),
      days: new Set(mine.map((r) => r.date)).size,
      ...(o != null ? { open: o } : {}),
    };
  });
  const absences = all<{ employeeId: string; fromDate: string; toDate: string; kind: Absence["kind"] }>(
    "SELECT employeeId, fromDate, toDate, kind FROM absences WHERE businessId = ? AND fromDate <= ? AND toDate >= ? ORDER BY fromDate, id", biz.id, to, from);
  return { from, to, people, records: rows.map(toRecord), absences };
}

const ms = z.number().int().min(946_684_800_000).max(4_102_444_800_000);   // 2000 .. 2100
export const recordBody = z.object({ employeeId: id, inAt: ms, outAt: ms.nullish(), note: optText(200) });
/** Adds or corrects a record. A corrected clock record stays "clock" unless its times change. */
export function putRecord(biz: BizRow, staff: StaffRow, recordId: string, b: z.infer<typeof recordBody>, now = Date.now()) {
  const any = get<{ businessId: string }>("SELECT businessId FROM attendance WHERE id = ?", recordId);
  if (any && any.businessId !== biz.id) throw conflict("id_conflict", "Id already in use");
  const ex = record(biz, recordId);
  if (!get("SELECT 1 FROM employees WHERE id = ? AND businessId = ?", b.employeeId, biz.id)) throw unprocessable("No such person");
  const outAt = b.outAt ?? null;
  if (b.inAt > now) throw unprocessable("The time in is in the future");
  if (outAt !== null) {
    if (outAt <= b.inAt) throw unprocessable("The time out must be after the time in");
    if (outAt - b.inAt > MAX_SHIFT) throw unprocessable("A shift is at most 24 hours");
    if (outAt > now) throw unprocessable("The time out is in the future");
  } else {
    const open = openOf(b.employeeId);
    if (open && open.id !== recordId) throw conflict("already_in", "This person already has a record with no time out");
  }
  const source = ex && ex.inAt === b.inAt && ex.outAt === outAt ? ex.source : "manual";
  const v = [b.employeeId, eatDate(b.inAt), b.inAt, outAt, b.note ?? null, source, staff.id, now];
  if (ex) run("UPDATE attendance SET employeeId = ?, date = ?, inAt = ?, outAt = ?, note = ?, source = ?, byStaffId = ?, updatedAt = ? WHERE id = ? AND businessId = ?", ...v, recordId, biz.id);
  else run("INSERT INTO attendance (employeeId, date, inAt, outAt, note, source, byStaffId, updatedAt, createdAt, id, businessId) VALUES (?,?,?,?,?,?,?,?,?,?,?)", ...v, now, recordId, biz.id);
  return { view: toRecord(record(biz, recordId)!), created: !ex };
}

export function deleteRecord(biz: BizRow, recordId: string) {
  if (!record(biz, recordId)) throw notFound("Attendance record");
  run("DELETE FROM attendance WHERE id = ? AND businessId = ?", recordId, biz.id);
}
