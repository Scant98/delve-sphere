import type { Leave, Shift } from "@/lib/work";
import { eatDate, fmtTime } from "@/lib/client";
import { Badge } from "./ui";
import { fmtDay } from "./books/bits";

export function ShiftTime({ shift: s }: { shift: Shift }) {
  const day = eatDate(s.startsAt), end = eatDate(s.endsAt);
  return <div>
    <p>{fmtDay(day)} · <span className="tnum font-semibold">{fmtTime(s.startsAt)} – {fmtTime(s.endsAt)}</span>{end !== day && " next day"}</p>
    {s.note && <p className="text-sm break-words text-signal">{s.note}</p>}
  </div>;
}

export function LeaveDetails({ leave: r }: { leave: Leave }) {
  return <div className="space-y-1">
    <div className="flex flex-wrap items-center gap-2">
      <span className="capitalize">{r.kind} leave</span>
      <Badge tone={r.status === "approved" ? "teal" : r.status === "pending" ? "warn" : "neutral"}>
        {r.status}{r.paid !== null && (r.paid ? " · paid" : " · unpaid")}
      </Badge>
    </div>
    <p className="text-sm">{fmtDay(r.fromDate)}{r.toDate !== r.fromDate && " – " + fmtDay(r.toDate)}</p>
    {r.note && <p className="text-sm break-words text-signal">{r.note}</p>}
    {r.reply && <p className="text-sm break-words">Manager reply · {r.reply}</p>}
  </div>;
}
