import type { AttendanceMe } from "./attendance.ts";
import type { Absence, Payslip } from "./books.ts";

export interface Shift {
  id: string; employeeId: string; startsAt: number; endsAt: number; note: string | null;
}
export interface Leave {
  id: string; employeeId: string; fromDate: string; toDate: string;
  kind: Absence["kind"]; note: string | null; createdAt: number;
  status: "pending" | "approved" | "declined" | "cancelled";
  reply: string | null; decidedAt: number | null; paid: boolean | null;
}
export interface Schedule {
  people: { id: string; name: string; linked: number }[];
  shifts: Shift[]; leave: (Leave & { mine: boolean })[];
}
export interface MyWork {
  linked: true; business: string; backOffice: boolean; today: string;
  person: { name: string; job: string | null; phone: string | null; email: string | null };
  attendance: AttendanceMe; shifts: Shift[]; leave: Leave[];
  status: "paid" | "pending" | "nothing_due";
  slips: (Payslip & { paidAt: number })[];
}
