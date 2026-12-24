import { forbidden, MANAGERS, json, route, pathId, BOOKS } from "@/server/http";
import { get, tx } from "@/server/db";
import { absenceBody, deleteAbsence, putAbsence } from "@/server/books/people";

export const PUT = route({ fresh: true, roles: BOOKS }, async (c) => {
  const id = pathId(c);
  const b = await c.body(absenceBody);
  const r = tx(() => putAbsence(c.biz, id, b));
  return json(r.view, r.created ? 201 : 200);
});
export const DELETE = route({ fresh: true, roles: BOOKS }, (c) => {
  const id = pathId(c);
  tx(() => {
    const leave = get<{ requestedBy: string; staffId: string | null }>(
      `SELECT r.requestedBy,e.staffId FROM leave_requests r JOIN employees e ON e.id=r.employeeId AND e.businessId=r.businessId
       WHERE r.businessId=? AND r.absenceId=?`, c.biz.id, id);
    if (leave && (!MANAGERS.includes(c.staff.role) || leave.requestedBy === c.staff.id || leave.staffId === c.staff.id))
      throw forbidden("Another manager must cancel approved leave");
    deleteAbsence(c.biz, id);
  });
  return json({ ok: true });
});
