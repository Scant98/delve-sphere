// Service Desk: a guest's problem as a task for one person, with the table and the order attached. The summary and the drafted answer are made on the till from fixed rules (src/lib/pos/desk.ts), not by AI.
// Money is never touched here: what was given to the guest is only noted, and a discount or a void is done on the bill, by those who may.
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { FIXES, ISSUE_KINDS, type DeskReport, type DeskView, type GuestIssue, type Issue } from "../lib/types.ts";
import type { BizRow, StaffRow } from "./auth.ts";
import { putMessage, type Guest, type Visit } from "./connect.ts";
import { all, emit, get, run } from "./db.ts";
import { conflict, forbidden, id, notFound, optText, unprocessable } from "./http.ts";
import { loadOrder } from "./orders.ts";
import { DAY, eatDayStart } from "./time.ts";

type Row = Record<string, unknown>;
const OPEN = "status IN ('open','working')";
const tell = (biz: BizRow, issueId: string, now: number) => emit(biz.id, "issue", issueId, { id: issueId }, undefined, now);
const SEL = `SELECT i.*, t.name AS tableName, o.number AS orderNumber, w.name AS ownerName, b.name AS byName, s.name AS solverName FROM issues i LEFT JOIN dining_tables t ON t.id = i.tableId LEFT JOIN orders o ON o.id = i.orderId
  LEFT JOIN staff w ON w.id = i.ownerId LEFT JOIN staff b ON b.id = i.byStaffId LEFT JOIN staff s ON s.id = i.solvedBy WHERE i.businessId = ?`;
const opt = <T>(v: unknown) => (v ?? undefined) as T | undefined;
const toIssue = (r: Row): Issue => ({
  id: r.id as string, kind: r.kind as Issue["kind"], item: opt(r.item), text: opt(r.text), status: r.status as Issue["status"], lang: r.lang === "sw" ? "sw" : "en", thread: opt(r.visitId), table: opt(r.tableName), tableId: opt(r.tableId), orderId: opt(r.orderId), orderNumber: opt(r.orderNumber),
  owner: r.ownerId ? { id: r.ownerId as string, name: r.ownerName as string } : undefined, by: opt(r.byName), at: r.createdAt as number, answeredAt: opt(r.answeredAt), solvedAt: opt(r.solvedAt), solver: opt(r.solverName), happy: !!r.happyAt, reopened: r.reopened as number, fix: opt(r.fix), note: opt(r.note),
  again: get<{ c: number }>("SELECT COUNT(*) c FROM issues WHERE businessId = ? AND id <> ? AND kind = ? AND item IS ? AND createdAt BETWEEN ? AND ?", r.businessId as string, r.id as string, r.kind as string, r.item as string | null, (r.createdAt as number) - 7 * DAY, r.createdAt as number)!.c,
});
const must = (biz: BizRow, issueId: string) => { const r = get(`${SEL} AND i.id = ?`, biz.id, issueId); if (!r) throw notFound("Problem"); return r; };

const kinds = z.enum(ISSUE_KINDS);
const base = { id, kind: kinds, item: optText(100), text: optText(300) };
export const helpBody = z.object({ ...base, lang: z.enum(["en", "sw"]).default("en") });
export const logBody = z.object({ ...base, orderId: id });

/** It goes to whoever serves that order or table, so there is always one person to look at first; without one, anybody can take it. */
function make(biz: BizRow, b: { id: string; kind: Issue["kind"]; item?: string; text?: string; lang?: string }, p: { visit?: Visit; orderId: string | null; tableId: string | null; staff?: StaffRow }, now: number) {
  const o = p.orderId ? get<{ staffId: string }>("SELECT staffId FROM orders WHERE id = ?", p.orderId) : p.tableId ? get<{ staffId: string }>("SELECT staffId FROM orders WHERE tableId = ? AND businessId = ? AND status IN ('open','billing') ORDER BY createdAt DESC LIMIT 1", p.tableId, biz.id) : undefined;
  const owner = p.staff?.id ?? (o && get<{ id: string }>("SELECT id FROM staff WHERE id = ? AND active = 1", o.staffId)?.id) ?? null;
  run("INSERT INTO issues (id, businessId, visitId, orderId, tableId, kind, item, text, lang, ownerId, byStaffId, status, answeredAt, createdAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    b.id, biz.id, p.visit?.id ?? null, p.orderId, p.tableId, b.kind, b.item ?? null, b.text ?? null, b.lang ?? "en", owner, p.staff?.id ?? null, p.staff ? "working" : "open", p.staff ? now : null, now);
  tell(biz, b.id, now);
}
/** From the guest's page. One at a time: while somebody is on it, more is written as messages. */
export function guestHelp(g: Guest, b: z.infer<typeof helpBody>) {
  const { biz, visit, now } = g, old = get<{ visitId: string }>("SELECT visitId FROM issues WHERE id = ?", b.id);
  if (old) { if (old.visitId !== visit.id) throw conflict("id_conflict", "Id already in use"); return; }
  if (get(`SELECT 1 FROM issues WHERE visitId = ? AND ${OPEN}`, visit.id)) throw conflict("help_waiting", "Somebody is already looking at this");
  // A dish is only noted when it is on the order this guest can see.
  const item = b.item && visit.orderId && loadOrder(biz.id, visit.orderId)?.items.some((i) => !i.voided && i.name === b.item) ? b.item : undefined;
  make(biz, { ...b, item }, { visit, orderId: visit.orderId, tableId: visit.tableId }, now);
  putMessage(biz, visit.id, { id: randomUUID(), kind: "help", text: `${b.kind}\n${[item, b.text].filter(Boolean).join(": ")}` }, now);
}
export const verdictBody = z.object({ issueId: id, ok: z.boolean() });
/** Only the guest can say that it is right now. "Not yet" opens it again, for the same person. */
export function guestVerdict({ biz, visit, now }: Guest, b: z.infer<typeof verdictBody>) {
  const i = get<Row>("SELECT * FROM issues WHERE id = ? AND visitId = ?", b.issueId, visit.id);
  if (!i) throw notFound("Problem");
  if (i.status !== "solved") return;
  if (b.ok) run("UPDATE issues SET status = 'closed', happyAt = ? WHERE id = ?", now, b.issueId);
  else run("UPDATE issues SET status = 'open', solvedAt = NULL, solvedBy = NULL, reopened = reopened + 1, reopenedAt = ? WHERE id = ?", now, b.issueId);
  putMessage(biz, visit.id, { id: randomUUID(), kind: b.ok ? "happy" : "again", text: "" }, now);
  tell(biz, b.issueId, now);
}
export const guestIssue = (visitId: string): GuestIssue | undefined => {
  const i = get<Row>("SELECT i.id, i.kind, i.status, s.name AS owner FROM issues i LEFT JOIN staff s ON s.id = i.ownerId WHERE i.visitId = ? ORDER BY i.createdAt DESC, i.rowid DESC LIMIT 1", visitId);
  return i && i.status !== "closed" ? { id: i.id as string, kind: i.kind as Issue["kind"], status: i.status as GuestIssue["status"], owner: i.status === "working" ? opt(i.owner) : undefined } : undefined;
};
/** An answer in the conversation is an answer to the problem. Whoever answers first has it, if nobody had. */
export function answered(biz: BizRow, staff: StaffRow, visitId: string, now: number) {
  const i = get<{ id: string }>("SELECT id FROM issues WHERE visitId = ? AND status = 'open'", visitId);
  if (!i) return;
  run("UPDATE issues SET status = 'working', answeredAt = COALESCE(answeredAt, ?), ownerId = COALESCE(ownerId, ?) WHERE id = ?", now, staff.id, i.id);
  tell(biz, i.id, now);
}

/** Said to a waiter instead of typed on a phone: most problems are. */
export function logIssue(biz: BizRow, staff: StaffRow, b: z.infer<typeof logBody>, now = Date.now()) {
  const o = loadOrder(biz.id, b.orderId);
  if (!o) throw notFound("Order");
  const old = get<{ orderId: string }>("SELECT orderId FROM issues WHERE id = ?", b.id);
  if (old) { if (old.orderId !== b.orderId) throw conflict("id_conflict", "Id already in use"); } else make(biz, b, { orderId: b.orderId, tableId: o.tableId ?? null, staff }, now);
  return toIssue(must(biz, b.id));
}
export const ownerBody = z.object({ staffId: id });
export function giveTo(biz: BizRow, staff: StaffRow, issueId: string, staffId: string, now = Date.now()) {
  const i = must(biz, issueId);
  if (staffId !== staff.id && staff.role !== "manager" && staff.role !== "owner") throw forbidden("Only a manager can give this to someone else");
  if (!get("SELECT 1 FROM staff WHERE id = ? AND businessId = ? AND active = 1 AND role IN ('waiter','cashier','manager','owner')", staffId, biz.id)) throw unprocessable("Unknown member of staff");
  if (i.status === "closed" || i.status === "solved") throw conflict("issue_closed", "This problem is already solved");
  if (i.ownerId !== staffId) { run("UPDATE issues SET ownerId = ? WHERE id = ?", staffId, issueId); tell(biz, issueId, now); }
  return toIssue(must(biz, issueId));
}
export const solveBody = z.object({ fix: z.enum(FIXES), note: optText(300) });
export function solve(biz: BizRow, staff: StaffRow, issueId: string, b: z.infer<typeof solveBody>, now = Date.now()) {
  const i = must(biz, issueId);
  if (i.status === "closed" || i.status === "solved") return toIssue(i);
  if (b.fix === "other" && !b.note) throw unprocessable("note is required");
  const asks = !!i.visitId && !!get("SELECT 1 FROM guest_visits WHERE id = ? AND closedAt IS NULL", i.visitId as string);   // somebody is there to ask
  run("UPDATE issues SET status = ?, answeredAt = COALESCE(answeredAt, ?), solvedAt = ?, solvedBy = ?, ownerId = COALESCE(ownerId, ?), fix = ?, note = ? WHERE id = ?", asks ? "solved" : "closed", now, now, staff.id, staff.id, b.fix, b.note ?? null, issueId);
  if (asks) putMessage(biz, i.visitId as string, { id: randomUUID(), kind: "solved", text: "", staffId: staff.id }, now);
  tell(biz, issueId, now);
  return toIssue(must(biz, issueId));
}
export function deskView(biz: BizRow, now = Date.now()): DeskView {
  return { open: all(`${SEL} AND i.${OPEN} ORDER BY i.createdAt LIMIT 100`, biz.id).map(toIssue), done: all(`${SEL} AND i.status IN ('solved','closed') AND i.solvedAt >= ? ORDER BY i.solvedAt DESC LIMIT 50`, biz.id, eatDayStart(now)).map(toIssue) };
}

const middle = (l: number[]) => (l.length ? Math.round([...l].sort((a, b) => a - b)[Math.floor(l.length / 2)] / 60_000) : undefined);
export function deskReport(biz: BizRow, now = Date.now()): DeskReport {
  const l = all<Row>(`${SEL} AND i.createdAt >= ?`, biz.id, now - 30 * DAY), count = (f: (r: Row) => unknown) => [...Map.groupBy(l.filter((r) => f(r)), (r) => f(r) as string)].map(([name, x]) => ({ name, count: x.length })).sort((a, b) => b.count - a.count);
  const done = l.filter((r) => r.solvedAt), took = (x: Row[], k: string) => middle(x.filter((r) => r[k]).map((r) => (r[k] as number) - (r.createdAt as number)));
  return {
    total: l.length, open: l.length - done.length, happy: l.filter((r) => r.happyAt).length, reopened: l.filter((r) => (r.reopened as number) > 0).length, answer: took(l.filter((r) => !r.byStaffId), "answeredAt"), solve: took(done, "solvedAt"),
    kinds: count((r) => r.kind) as DeskReport["kinds"], dishes: count((r) => r.item).slice(0, 5),
    people: [...Map.groupBy(done, (r) => r.solverName as string)].map(([name, x]) => ({ name, count: x.length, minutes: took(x, "solvedAt")! })).sort((a, b) => b.count - a.count),
  };
}
