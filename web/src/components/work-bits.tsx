import type { Absence } from "@/lib/books";
import type { Leave, Shift } from "@/lib/work";
import { eatDate, fmtTime } from "@/lib/client";
import { Status } from "./office-bits";
import { fmtDay } from "./books/bits";

export const LEAVE: Record<Absence["kind"], string> = { annual: "Annual leave", sick: "Sick leave", maternity: "Maternity leave", unpaid: "Unpaid leave", other: "Other leave" };
const STATE: Record<Leave["status"], string> = { pending: "Pending", approved: "Approved", declined: "Declined", cancelled: "Cancelled" };

export function ShiftTime({ shift: s }: { shift: Shift }) {
  const day = eatDate(s.startsAt), end = eatDate(s.endsAt);
  return <div>
    <p>{fmtDay(day)} · <span className="tnum font-semibold">{fmtTime(s.startsAt)} – {fmtTime(s.endsAt)}</span>{end !== day && " next day"}</p>
    {s.note && <p className="text-sm break-words text-signal">{s.note}</p>}
  </div>;
}

export function LeaveDetails({ leave: r }: { leave: Leave }) {
  return <div className="space-y-0.5">
    <div className="flex flex-wrap items-center gap-x-3">
      <span className="font-medium">{LEAVE[r.kind]}</span>
      <Status tone={r.status === "approved" ? "teal" : r.status === "pending" ? "warn" : "neutral"}>
        {STATE[r.status]}{r.paid !== null && (r.paid ? " · paid" : " · unpaid")}
      </Status>
    </div>
    <p className="tnum text-sm">{fmtDay(r.fromDate)}{r.toDate !== r.fromDate && " – " + fmtDay(r.toDate)}</p>
    {r.note && <p className="text-sm break-words text-signal">{r.note}</p>}
    {r.reply && <p className="text-sm break-words">Manager reply · {r.reply}</p>}
  </div>;
}
