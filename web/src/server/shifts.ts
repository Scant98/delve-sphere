// Closing a shift (SPEC §15). A waiter finishes every bill and hands over to the cashier, who confirms; a cashier counts the money beside what the
// system expects. Each payment (cashier) and bill (waiter) is counted by exactly one closing: it carries that closing's id from then on, so what
// arrives later, such as a payment taken offline, belongs to the next one. Call the write functions inside tx().
import { z } from "zod";
import { netPayments } from "../lib/pay-methods.ts";
import type { OrderStatus, OrderType, ShiftAsk, ShiftClose, ShiftFigures, ShiftView, TillReport } from "../lib/types.ts";
import type { BizRow, StaffRow } from "./auth.ts";
import { all, emit, get, run } from "./db.ts";
import { conflict, id, money, notFound, optText, unprocessable } from "./http.ts";
import { opt } from "./views.ts";
import { parseTime, summary } from "./reports.ts";
import { eatDate } from "./time.ts";

const amounts = z.record(z.string().min(1).max(40), z.number().int().min(0).max(100_000_000_000));
export const closeBody = z.object({
  id, /** `byMethod` as it stood on the screen: what was counted must be what is closed. */ seen: amounts,
  float: money.default(0), counted: amounts.optional(), left: money.default(0), note: optText(300),
});
export const answerBody = z.object({ action: z.enum(["confirm", "return"]), reason: optText(200) });
const kindOf = (s: StaffRow) => (s.role === "waiter" ? "waiter" : "cashier");

// ---------- reading ----------
interface Pay { id: string; orderId: string; method: string; amount: number; createdAt: number; mine: number; paid: number; total: number; status: string; opened: number }
function figures(biz: BizRow, staff: StaffRow): ShiftFigures {
  const waiter = kindOf(staff) === "waiter";
  // All payments of a bill, other people's too: the change is taken off the last cash, whoever took it.
  const rows = all<Pay>(`SELECT p.id, p.orderId, p.method, p.amount, p.createdAt, (p.staffId = ? AND p.closeId IS NULL) AS mine, o.paid, o.total, o.status, o.createdAt AS opened
    FROM payments p JOIN orders o ON o.id = p.orderId WHERE o.businessId = ? AND ${waiter
      ? "o.staffId = ? AND o.closeId IS NULL AND o.status = 'paid'" : "o.id IN (SELECT orderId FROM payments WHERE staffId = ? AND closeId IS NULL)"}
    ORDER BY p.createdAt, p.rowid`, staff.id, biz.id, staff.id);
  const bills = new Map<string, Pay[]>();
  for (const r of rows) bills.set(r.orderId, [...(bills.get(r.orderId) ?? []), r]);
  const f: ShiftFigures = { sales: 0, total: 0, byMethod: {} };
  for (const payments of bills.values()) {
    const { paid, total, status, opened } = payments[0];
    if (status === "paid") f.sales++;
    for (const p of netPayments({ payments, paid, total })) {
      if (!waiter && !p.mine) continue;
      f.total += p.amount; f.byMethod[p.method] = (f.byMethod[p.method] ?? 0) + p.amount;
      f.since = Math.min(f.since ?? Infinity, waiter ? opened : p.createdAt);
    }
  }
  return f;
}

const SEL = `SELECT c.*, (SELECT name FROM staff WHERE id = c.staffId) AS staffName, (SELECT name FROM staff WHERE id = c.byStaffId) AS byName FROM shift_closes c WHERE c.businessId = ?`;
const closeOf = (r: Record<string, unknown>): ShiftClose => ({
  ...JSON.parse(r.data as string), id: r.id, kind: r.kind, status: r.status, staffId: r.staffId, staffName: r.staffName ?? "", since: opt(r.since), at: r.at,
  byName: opt(r.byName), byAt: opt(r.byAt), reply: opt(r.reply),
});
const closes = (biz: BizRow, where: string, ...p: (string | number)[]) => all(`${SEL} AND ${where}`, biz.id, ...p).map(closeOf);
const one = (biz: BizRow, closeId: string) => closes(biz, "c.id = ?", closeId)[0];

/** For the snapshot: only that somebody waits. The change stream reaches every member of staff, so it carries no figures. */
export const shiftsWaiting = (businessId: string): ShiftAsk[] => all<ShiftAsk & Record<string, unknown>>("SELECT id, staffId FROM shift_closes WHERE businessId = ? AND status = 'waiting' ORDER BY at", businessId).map((r) => ({ id: r.id, staffId: r.staffId }));

const unfinished = (biz: BizRow, staff: StaffRow): ShiftView["open"] =>
  all<{ id: string; number: number; type: OrderType; tableName: string | null; total: number; status: OrderStatus }>(
    `SELECT o.id, o.number, o.type, o.total, o.status, (SELECT name FROM dining_tables WHERE id = o.tableId) AS tableName
     FROM orders o WHERE o.businessId = ? AND o.staffId = ? AND o.status IN ('open','billing') ORDER BY o.createdAt`, biz.id, staff.id)
    .map((o) => ({ ...o, tableName: o.tableName ?? undefined }));

export function shiftView(biz: BizRow, staff: StaffRow): ShiftView {
  const kind = kindOf(staff);
  return {
    kind, ...figures(biz, staff), open: kind === "waiter" ? unfinished(biz, staff) : [], waiting: kind === "cashier" ? closes(biz, "c.status = 'waiting' ORDER BY c.at") : [],
    float: kind === "cashier" ? closes(biz, "c.kind = 'cashier' ORDER BY c.at DESC, c.rowid DESC LIMIT 1")[0]?.left ?? 0 : 0,
    last: closes(biz, "c.staffId = ? ORDER BY c.at DESC, c.rowid DESC LIMIT 1", staff.id)[0],
  };
}

export const closesBetween = (biz: BizRow, from: number, to: number) => closes(biz, "c.status <> 'returned' AND c.at >= ? AND c.at < ? ORDER BY c.at DESC, c.rowid DESC", from, to);

/** One day for the person at the till. Day by day, and nothing that the bills on the till do not already show. */
export function tillReport(biz: BizRow, askedDay: string | null, now = Date.now()): TillReport {
  const day = askedDay || eatDate(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > eatDate(now)) throw unprocessable("day must be YYYY-MM-DD, not in the future");
  const from = parseTime(day, false), to = parseTime(day, true), s = summary(biz, new URLSearchParams({ from: day }), now, 200);
  const count = (where: string, ...p: number[]) => { const r = get<{ n: number; t: number }>(`SELECT COUNT(*) n, COALESCE(SUM(total), 0) t FROM orders WHERE businessId = ? AND ${where}`, biz.id, ...p)!; return { orders: r.n, total: r.t }; };
  return {
    day, orders: s.orders, gross: s.gross, vat: s.vat, discounts: s.discounts, byMethod: s.byMethod, payments: s.payments, unfinished: s.unfinished, topProducts: s.topProducts, byStaff: s.byStaff,
    cancelled: count("status = 'void' AND closedAt >= ? AND closedAt < ?", from, to), open: count("status IN ('open','billing')"), closes: closesBetween(biz, from, to),
  };
}

// ---------- closing ----------
const same = (a: Record<string, number>, b: Record<string, number>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => (a[k] ?? 0) === (b[k] ?? 0));

export function closeShift(biz: BizRow, staff: StaffRow, b: z.infer<typeof closeBody>, now = Date.now()): { close: ShiftClose; created: boolean } {
  const known = get<{ staffId: string }>("SELECT staffId FROM shift_closes WHERE id = ?", b.id);
  if (known) { if (known.staffId !== staff.id) throw conflict("id_conflict", "Id already in use"); return { close: one(biz, b.id), created: false }; }
  const kind = kindOf(staff), f = figures(biz, staff), { since, ...sums } = f;
  let data: Omit<ShiftFigures, "since"> & Partial<ShiftClose> = sums;
  if (kind === "waiter") {
    if (get("SELECT 1 FROM shift_closes WHERE staffId = ? AND status = 'waiting'", staff.id)) throw conflict("already_waiting", "The cashier has not confirmed your last closing yet");
    if (unfinished(biz, staff).length) throw conflict("bills_open", "Finish all your tables first");
    if (!f.sales) throw conflict("nothing_to_close", "There is nothing to hand over");
  } else if (shiftsWaiting(biz.id).length) throw conflict("waiters_waiting", "Confirm the waiters first, or send them back");
  if (!same(b.seen, f.byMethod)) throw conflict("changed", "The figures have changed since you opened this page. Look at them again.");
  if (kind === "cashier") {
    const counted = b.counted ?? {}, expected: Record<string, number> = { ...f.byMethod, cash: (f.byMethod.cash ?? 0) + b.float };
    if (Object.keys(expected).some((m) => counted[m] === undefined)) throw unprocessable("Count every payment method that took money, and the cash");
    if (Object.keys(counted).some((m) => expected[m] === undefined)) throw unprocessable("A counted payment method took no money in this shift");
    if (b.left > counted.cash) throw unprocessable("You cannot leave more cash in the drawer than you counted");
    const off = Object.fromEntries(Object.keys(expected).map((m) => [m, counted[m] - expected[m]]).filter(([, n]) => n));
    data = { ...data, float: b.float, counted, left: b.left, note: b.note, off, difference: Object.values<number>(off).reduce((n, x) => n + x, 0) };
  }
  run("INSERT INTO shift_closes (id, businessId, staffId, kind, status, since, at, data) VALUES (?,?,?,?,?,?,?,?)", b.id, biz.id, staff.id, kind, kind === "waiter" ? "waiting" : "closed", since ?? null, now, JSON.stringify(data));
  if (kind === "waiter") {
    run("UPDATE orders SET closeId = ? WHERE staffId = ? AND closeId IS NULL AND status IN ('paid','void')", b.id, staff.id);
    emit(biz.id, "shift", b.id, { id: b.id, staffId: staff.id } satisfies ShiftAsk, undefined, now);
  } else run("UPDATE payments SET closeId = ? WHERE staffId = ? AND closeId IS NULL", b.id, staff.id);
  return { close: one(biz, b.id), created: true };
}

/** The cashier agrees with a waiter's closing, or sends it back: then its bills are the waiter's again, to close once more. */
export function answerShift(biz: BizRow, staff: StaffRow, closeId: string, b: z.infer<typeof answerBody>, now = Date.now()): ShiftClose {
  const c = one(biz, closeId), status = b.action === "confirm" ? "confirmed" : "returned";
  if (!c || c.kind !== "waiter") throw notFound("Closing");
  if (c.status === status) return c;
  if (c.status !== "waiting") throw conflict("already_answered", "Somebody has already answered this");
  run("UPDATE shift_closes SET status = ?, byStaffId = ?, byAt = ?, reply = ? WHERE id = ?", status, staff.id, now, b.reason ?? null, closeId);
  if (status === "returned") run("UPDATE orders SET closeId = NULL WHERE closeId = ?", closeId);
  emit(biz.id, "shift", closeId, null, undefined, now);
  return one(biz, closeId);
}
