import { randomUUID } from "node:crypto";
import { z } from "zod";
import { MARK_KINDS, PAYMENT_METHODS, type Role } from "../lib/types.ts";
import { all, bool, emit, get, run } from "./db.ts";
import { conflict, forbidden, notFound, unprocessable, id, money, text, optText } from "./http.ts";
import { revokeSessions, pinSchema, type BizRow, type StaffRow } from "./auth.ts";
import { VERTICALS, roleAllowed } from "./verticals.ts";
import { toBusiness, toCategory, toProduct, toStaff, toTable } from "./views.ts";

type R = Record<string, unknown>;
const b01 = (v: boolean) => (v ? 1 : 0);

export const categoryBody = z.object({ name: text(60), sort: z.number().int().min(-1000).max(100000).optional() });
export const productBody = z.object({
  categoryId: id, name: text(100), price: z.number().int().min(0).max(100_000_000),
  available: z.boolean().default(true), needsPrep: z.boolean().default(true),
});
const layoutFields = {
  x: z.number().int().min(0).max(6000).nullish(), y: z.number().int().min(0).max(6000).nullish(),
  rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).optional(),
  shape: z.enum(["round", "square", "rect"]).nullish(),
};
export const tableBody = z.object({ name: text(30), seats: z.number().int().min(1).max(200), zone: optText(40), active: z.boolean().default(true), ...layoutFields });
/** One save of the floor-plan editor: every change, or none. */
export const layoutBody = z.object({
  tables: z.array(z.object({ id, name: text(30), seats: z.number().int().min(1).max(200), zone: optText(40), ...layoutFields })).max(300),
  remove: z.array(id).max(300).default([]),
  /** The whole list of landmarks; left out = unchanged. */
  marks: z.array(z.object({ id, kind: z.enum(MARK_KINDS), zone: optText(40), x: z.number().int().min(0).max(6000), y: z.number().int().min(0).max(6000), w: z.number().int().min(20).max(2000), h: z.number().int().min(20).max(2000) })).max(40)
    .refine((m) => new Set(m.map((x) => x.id)).size === m.length, "duplicate landmarks").optional(),
}).refine((b) => new Set([...b.tables.map((t) => t.id), ...b.remove]).size === b.tables.length + b.remove.length, "duplicate tables");
export const staffBody = z.object({
  name: text(60), username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, "username: 3-32 chars a-z 0-9 . _ -"),
  role: z.enum(["owner", "manager", "accountant", "cashier", "waiter", "kitchen"]), pin: pinSchema.optional(), active: z.boolean().default(true),
});
const clearable = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v === undefined ? undefined : v || null));
const unique = <X,>(l: X[], key: (x: X) => string) => new Set(l.map((x) => key(x).toLowerCase())).size === l.length;
export const businessBody = z.object({
  /** The whole set-up; left out = unchanged, null = this business does not deliver. */
  delivery: z.object({
    areas: z.array(z.object({ name: text(40), fee: money })).min(1).max(100).refine((l) => unique(l, (a) => a.name), "two areas have the same name"),
    riders: z.array(z.object({ id, name: text(60), phone: optText(30) })).max(100).refine((l) => unique(l, (r) => r.id) && unique(l, (r) => r.name), "two riders have the same name"),
  }).nullish().transform((v) => (v === undefined ? undefined : v && JSON.stringify(v))),
  /** Kitchen Pulse: minutes for every order, for every dish in the queue, and how wide the answer is. null = off. */
  pulse: z.object({ base: z.number().min(0).max(90), per: z.number().min(0).max(15), spread: z.number().min(5).max(60) }).nullish().transform((v) => (v === undefined ? undefined : v && JSON.stringify(v))),
  name: text(100).optional(), tin: clearable(40), vrn: clearable(40), address: clearable(200), phone: clearable(40),
  receiptFooter: clearable(300), vatRatePercent: z.number().int().min(0).max(30).optional(),
  paymentMethods: z.array(z.enum(PAYMENT_METHODS)).min(1).max(PAYMENT_METHODS.length).refine((a) => new Set(a).size === a.length, "duplicate methods")
    .transform((a) => JSON.stringify(PAYMENT_METHODS.filter((m) => a.includes(m)))).optional(),
});

/** Existing row of this id, 404-free: another tenant's id is a conflict, never a read. */
function owned(table: string, rowId: string, biz: BizRow): R | undefined {
  const r = get(`SELECT * FROM ${table} WHERE id = ?`, rowId);
  if (r && r.businessId !== biz.id) throw conflict("id_conflict", "Id already in use");
  return r;
}
function mine(table: string, rowId: string, biz: BizRow): R {
  const r = get(`SELECT * FROM ${table} WHERE id = ? AND businessId = ?`, rowId, biz.id);
  if (!r) throw notFound();
  return r;
}

export function putCategory(biz: BizRow, cid: string, b: z.infer<typeof categoryBody>) {
  const ex = owned("categories", cid, biz);
  if (ex) run("UPDATE categories SET name = ?, sort = ?, active = 1 WHERE id = ?", b.name, b.sort ?? (ex.sort as number), cid);
  else run("INSERT INTO categories (id, businessId, name, sort) VALUES (?,?,?,?)", cid, biz.id, b.name, b.sort ?? 0);
  const v = toCategory(get("SELECT * FROM categories WHERE id = ?", cid)!);
  emit(biz.id, "category", cid, v);
  return { view: v, created: !ex };
}

export function deleteCategory(biz: BizRow, cid: string) {
  mine("categories", cid, biz);
  run("UPDATE categories SET active = 0 WHERE id = ?", cid);
  for (const p of all<{ id: string }>("SELECT id FROM products WHERE categoryId = ? AND active = 1", cid)) archiveProduct(biz, p.id);
  emit(biz.id, "category", cid, null);
}

export function putProduct(biz: BizRow, pid: string, b: z.infer<typeof productBody>) {
  const ex = owned("products", pid, biz);
  if (!get("SELECT 1 FROM categories WHERE id = ? AND businessId = ? AND active = 1", b.categoryId, biz.id)) throw unprocessable("Unknown category");
  if (ex) run("UPDATE products SET categoryId = ?, name = ?, price = ?, available = ?, needsPrep = ?, active = 1 WHERE id = ?", b.categoryId, b.name, b.price, b01(b.available), b01(b.needsPrep), pid);
  else run("INSERT INTO products (id, businessId, categoryId, name, price, available, needsPrep) VALUES (?,?,?,?,?,?,?)", pid, biz.id, b.categoryId, b.name, b.price, b01(b.available), b01(b.needsPrep));
  const v = toProduct(get("SELECT * FROM products WHERE id = ?", pid)!);
  emit(biz.id, "product", pid, v);
  return { view: v, created: !ex };
}
function archiveProduct(biz: BizRow, pid: string) {
  run("UPDATE products SET active = 0 WHERE id = ?", pid);
  emit(biz.id, "product", pid, null);
}
/** A new photograph, or null to take it away. `picture` in the view is its version, so every screen fetches the new one. */
export function setPicture(biz: BizRow, pid: string, pic: { data: Uint8Array; small: Uint8Array } | null) {
  if (!mine("products", pid, biz).active) throw notFound("Product");
  if (pic) run("INSERT INTO product_pictures (productId, businessId, data, small, createdAt) VALUES (?,?,?,?,?) ON CONFLICT(productId) DO UPDATE SET data = excluded.data, small = excluded.small, createdAt = excluded.createdAt", pid, biz.id, pic.data, pic.small, Date.now());
  else run("DELETE FROM product_pictures WHERE productId = ?", pid);
  run("UPDATE products SET picture = ? WHERE id = ?", pic ? randomUUID() : null, pid);
  const v = toProduct(get("SELECT * FROM products WHERE id = ?", pid)!);
  emit(biz.id, "product", pid, v);
  return v;
}
export function getPicture(biz: BizRow, pid: string, small: boolean) {
  const r = get<{ data: Uint8Array; picture: string }>(`SELECT x.${small ? "small" : "data"} AS data, p.picture FROM products p JOIN product_pictures x ON x.productId = p.id WHERE p.id = ? AND p.businessId = ?`, pid, biz.id);
  if (!r) throw notFound("Picture");
  return r;
}
export function deleteProduct(biz: BizRow, pid: string) { mine("products", pid, biz); archiveProduct(biz, pid); }

export function putTable(biz: BizRow, tid: string, b: z.infer<typeof tableBody>) {
  if (!VERTICALS[biz.vertical].tables) throw unprocessable("Tables are not enabled for this business");
  const ex = owned("dining_tables", tid, biz);
  if (ex) run("UPDATE dining_tables SET name = ?, seats = ?, zone = ?, active = ?, archived = 0 WHERE id = ?", b.name, b.seats, b.zone ?? null, b01(b.active), tid);
  else run("INSERT INTO dining_tables (id, businessId, name, seats, zone, active) VALUES (?,?,?,?,?,?)", tid, biz.id, b.name, b.seats, b.zone ?? null, b01(b.active));
  // Clients that know nothing of the floor plan leave these out, and the table keeps its place.
  const place = { posX: b.x, posY: b.y, rotation: b.rotation, shape: b.shape };
  for (const [col, v] of Object.entries(place)) if (v !== undefined) run(`UPDATE dining_tables SET ${col} = ? WHERE id = ?`, v, tid);
  const v = toTable(get("SELECT * FROM dining_tables WHERE id = ?", tid)!);
  emit(biz.id, "table", tid, v);
  return { view: v, created: !ex };
}
/**
 * Saves the floor plan in one transaction. A table with an open or billing order may be moved or turned,
 * but not removed, renamed, resized or sent to another zone: people are sitting at it and its check carries its name.
 */
export function putLayout(biz: BizRow, b: z.infer<typeof layoutBody>) {
  const busy = (tid: string) => !!get("SELECT 1 FROM orders WHERE tableId = ? AND status IN ('open','billing')", tid);
  const stop = (name: string) => conflict("table_busy", `Table ${name} has an open order. Close it first, then change the table.`);
  for (const tid of b.remove) {
    const t = mine("dining_tables", tid, biz);
    if (busy(tid)) throw stop(t.name as string);
    if (!t.archived) deleteTable(biz, tid);
  }
  if (b.marks) {
    run("UPDATE businesses SET floorMarks = ? WHERE id = ?", JSON.stringify(b.marks), biz.id);
    emit(biz.id, "business", biz.id, toBusiness(get("SELECT * FROM businesses WHERE id = ?", biz.id)!));
  }
  return b.tables.map(({ id: tid, ...t }) => {
    const ex = owned("dining_tables", tid, biz);
    if (ex && (ex.name !== t.name || ex.seats !== t.seats || (ex.zone ?? null) !== (t.zone ?? null)) && busy(tid)) throw stop(ex.name as string);
    return putTable(biz, tid, { ...t, active: true }).view;
  });
}
export function deleteTable(biz: BizRow, tid: string) {
  mine("dining_tables", tid, biz);
  run("UPDATE dining_tables SET archived = 1 WHERE id = ?", tid);
  emit(biz.id, "table", tid, null);
}

// ---- staff ----
const LOW: Role[] = ["cashier", "waiter", "kitchen"];
/** Owners manage everyone; managers only the floor roles (no privilege escalation to owner/manager). */
const manageable = (actor: StaffRow, role: Role) => actor.role === "owner" || LOW.includes(role);
const activeOwners = (businessId: string) => all("SELECT id FROM staff WHERE businessId = ? AND role = 'owner' AND active = 1", businessId).length;

export function putStaff(biz: BizRow, actor: StaffRow, sid: string, b: z.infer<typeof staffBody>, pinHash: string | undefined, keepToken?: string) {
  const ex = owned("staff", sid, biz);
  const self = actor.id === sid;
  if (!roleAllowed(biz.vertical, b.role)) throw unprocessable(`Role ${b.role} is not available for ${biz.vertical}`);
  if (!ex && !pinHash) throw unprocessable("pin is required for new staff");
  if (ex) {
    if (self ? b.role !== ex.role || !b.active : !manageable(actor, ex.role as Role)) throw forbidden("You cannot change this account");
    if (ex.role === "owner" && (b.role !== "owner" || !b.active) && activeOwners(biz.id) <= 1) throw conflict("last_owner", "Cannot demote or deactivate the last owner");
  }
  if (!self && !manageable(actor, b.role)) throw forbidden("You cannot assign this role");
  const clash = get<{ id: string }>("SELECT id FROM staff WHERE businessId = ? AND username = ? AND id != ?", biz.id, b.username, sid);
  if (clash) throw conflict("username_taken", "Username already in use");
  if (ex) run("UPDATE staff SET name = ?, username = ?, role = ?, active = ?, pinHash = COALESCE(?, pinHash) WHERE id = ?", b.name, b.username, b.role, b01(b.active), pinHash ?? null, sid);
  else run("INSERT INTO staff (id, businessId, name, username, role, active, pinHash, createdAt) VALUES (?,?,?,?,?,?,?,?)", sid, biz.id, b.name, b.username, b.role, b01(b.active), pinHash!, Date.now());
  if (ex && (pinHash || !b.active || ex.role !== b.role || ex.username !== b.username)) run("DELETE FROM activation WHERE staffId=?", sid);
  if (ex && (pinHash || !b.active)) revokeSessions(sid, self ? keepToken : undefined);
  const v = toStaff(get("SELECT * FROM staff WHERE id = ?", sid)!);
  emit(biz.id, "staff", sid, v);
  return { view: v, created: !ex };
}

export function deleteStaff(biz: BizRow, actor: StaffRow, sid: string) {
  const t = mine("staff", sid, biz);
  if (sid === actor.id) throw conflict("self_delete", "You cannot deactivate yourself");
  if (!manageable(actor, t.role as Role)) throw forbidden("You cannot change this account");
  if (t.role === "owner" && bool(t.active) && activeOwners(biz.id) <= 1) throw conflict("last_owner", "Cannot deactivate the last owner");
  run("UPDATE staff SET active = 0 WHERE id = ?", sid);
  run("DELETE FROM activation WHERE staffId=?", sid);
  revokeSessions(sid);
  emit(biz.id, "staff", sid, toStaff(get("SELECT * FROM staff WHERE id = ?", sid)!));
}

export function patchBusiness(biz: BizRow, b: z.infer<typeof businessBody>) {
  if (b.delivery && !VERTICALS[biz.vertical].orderTypes.includes("takeaway")) throw unprocessable("Deliveries are not available for this kind of business");
  if (b.pulse && biz.vertical !== "restaurant") throw unprocessable("Kitchen times are not available for this kind of business");
  const cols = Object.entries(b).filter(([, v]) => v !== undefined);
  if (cols.length) run(`UPDATE businesses SET ${cols.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`, ...cols.map(([, v]) => v as string | number | null), biz.id);
  const v = toBusiness(get("SELECT * FROM businesses WHERE id = ?", biz.id)!);
  emit(biz.id, "business", biz.id, v);
  return v;
}
