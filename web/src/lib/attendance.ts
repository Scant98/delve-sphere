// HR attendance shapes (SPEC §12). Times are epoch ms; dates are EAT days "YYYY-MM-DD".
import type { Absence } from "./books.ts";

export interface AttendanceRecord { id: string; employeeId: string; date: string; inAt: number; outAt?: number; note?: string; source: "clock" | "manual" }
/** GET /attendance/me: the caller's own state. */
export interface AttendanceMe { linked: boolean; name?: string; open?: AttendanceRecord; today: AttendanceRecord[] }
/** POST /attendance/clock reply. */
export interface ClockResult { open?: AttendanceRecord; record: AttendanceRecord }
export interface AttendancePerson { employeeId: string; name: string; job?: string; staffId?: string; hours: number; days: number; open?: number }
export interface AttendanceView {
  from: string; to: string;
  people: AttendancePerson[];
  records: AttendanceRecord[];
  absences: { employeeId: string; fromDate: string; toDate: string; kind: Absence["kind"] }[];
}
/** Longest range GET /attendance accepts, in days. */
export const MAX_ATTENDANCE_DAYS = 62;
/** Longest shift, in ms. */
export const MAX_SHIFT = 24 * 3600_000;
