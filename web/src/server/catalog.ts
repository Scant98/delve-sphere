import { z } from "zod";
import { PAYMENT_METHODS, type PayMethod, type Role } from "../lib/types.ts";
import { METHOD_LABEL } from "../lib/money.ts";
import { isStandard } from "../lib/pay-methods.ts";
import { all, bool, emit, get, run } from "./db.ts";
import { bad, conflict, forbidden, notFound, unprocessable, id, text, optText } from "./http.ts";
import { revokeSessions, pinSchema, type BizRow, type StaffRow } from "./auth.ts";
import { VERTICALS, roleAllowed } from "./verticals.ts";
import { readMethods, toBusiness, toCategory, toProduct, toStaff, toTable } from "./views.ts";
import { methodAccount, renameMethodAccount, account } from "./books/chart.ts";

type R = Record<string, unknown>;
const b01 = (v: boolean) => (v ? 1 : 0);

export const categoryBody = z.object({ name: text(60), sort: z.number().int().min(-1000).max(100000).optional() });
export const productBody = z.object({
  categoryId: id, name: text(100), price: z.number().int().min(0).max(100_000_000),
  available: z.boolean().default(true), needsPrep: z.boolean().default(true),
});
export const tableBody = z.object({ name: text(30), seats: z.number().int().min(1).max(200), zone: optText(40), active: z.boolean().default(true) });
export const staffBody = z.object({
  name: text(60), username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, "username: 3-32 chars a-z 0-9 . _ -"),
  role: z.enum(["owner", "manager", "accountant", "cashier", "waiter", "kitchen"]), pin: pinSchema.optional(), active: z.boolean().default(true),
});
const MAX_METHODS = 30;
const clearable = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v === undefined ? undefined : v || null));
export const businessBody = z.object({
  name: text(100).optional(), tin: clearable(40), vrn: clearable(40), address: clearable(200), phone: clearable(40),
  receiptFooter: clearable(300), vatRatePercent: z.number().int().min(0).max(30).optional(),
  // Which methods are on. Names and rules, and adding one: putMethod.
  paymentMethods: z.array(z.union([z.enum(PAYMENT_METHODS), id])).min(1).max(MAX_METHODS).refine((a) => new Set(a).size === a.length, "duplicate methods").optional(),
  kitchenScreen: z.boolean().optional().transform((v) => (v === undefined ? undefined : b01(v))),   // owner only: checked in the route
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
export function deleteProduct(biz: BizRow, pid: string) { mine("products", pid, biz); archiveProduct(biz, pid); }

export function putTable(biz: BizRow, tid: string, b: z.infer<typeof tableBody>) {
  if (!VERTICALS[biz.vertical].tables) throw unprocessable("Tables are not enabled for this business");
  const ex = owned("dining_tables", tid, biz);
  if (ex) run("UPDATE dining_tables SET name = ?, seats = ?, zone = ?, active = ?, archived = 0 WHERE id = ?", b.name, b.seats, b.zone ?? null, b01(b.active), tid);
  else run("INSERT INTO dining_tables (id, businessId, name, seats, zone, active) VALUES (?,?,?,?,?,?)", tid, biz.id, b.name, b.seats, b.zone ?? null, b01(b.active));
  const v = toTable(get("SELECT * FROM dining_tables WHERE id = ?", tid)!);
  emit(biz.id, "table", tid, v);
  return { view: v, created: !ex };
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

export function patchBusiness(biz: BizRow, b: Partial<z.infer<typeof businessBody>>) {
  const { paymentMethods: on, ...rest } = b, cols = Object.entries(rest).filter(([, v]) => v !== undefined);
  if (cols.length) run(`UPDATE businesses SET ${cols.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`, ...cols.map(([, v]) => v as string | number | null), biz.id);
  if (on) {
    const list = methodsOf(biz);
    if (on.some((x) => !list.some((m) => m.id === x && !m.removed))) throw bad("paymentMethods: unknown payment method");
    saveMethods(biz, list.map((m) => ({ ...m, on: on.includes(m.id) })));
  }
  return emitBusiness(biz);
}
function emitBusiness(biz: BizRow) {
  const v = toBusiness(get("SELECT * FROM businesses WHERE id = ?", biz.id)!);
  emit(biz.id, "business", biz.id, v);
  return v;
}

// ---- payment methods (SPEC §3) ----
const methodsOf = (biz: BizRow) => readMethods(get("SELECT paymentMethods FROM businesses WHERE id = ?", biz.id)!.paymentMethods);
const nameOf = (m: PayMethod) => m.name ?? METHOD_LABEL[m.id];
function saveMethods(biz: BizRow, list: PayMethod[]) {
  if (!list.some((m) => m.on)) throw conflict("last_method", "At least one payment method must stay on");
  run("UPDATE businesses SET paymentMethods = ? WHERE id = ?", JSON.stringify(list), biz.id);
}

/** name: null or empty puts a standard method back to its standard name. */
export const methodBody = z.object({ name: z.string().trim().max(40).nullish(), needsRef: z.boolean().optional(), on: z.boolean().optional() });
/** Changes one method, or adds one under a new uuid. What is left out stays as it is. A removed one comes back only when named and
    switched on: a form opened before it was removed must not bring it back. */
export function putMethod(biz: BizRow, mid: string, b: z.infer<typeof methodBody>) {
  const list = methodsOf(biz), was = list.find((m) => m.id === mid), created = !was || !!was.removed;
  if (was?.removed && !(b.on && b.name)) throw conflict("method_removed", "This payment method was removed. Add it again to use it");
  const name = b.name === undefined ? was?.name : b.name || undefined;
  if (!name && !isStandard(mid)) throw unprocessable("Give the payment method a name");
  const next: PayMethod = { id: mid, needsRef: mid !== "cash" && (b.needsRef ?? was?.needsRef ?? true), on: b.on ?? (created || was!.on) };
  if (name && name !== METHOD_LABEL[mid]) next.name = name;
  const others = list.filter((m) => m.id !== mid && !m.removed);
  if (others.some((m) => nameOf(m).toLowerCase() === nameOf(next).toLowerCase())) throw conflict("name_taken", "Another payment method already has this name");
  if (created && others.length >= MAX_METHODS) throw conflict("too_many_methods", `A business can have ${MAX_METHODS} payment methods`);
  saveMethods(biz, was ? list.map((m) => (m.id === mid ? next : m)) : [...list, next]);
  // Books already set up: the account is there before the first payment, so money can be counted and moved in it.
  if (!isStandard(mid) && account(biz.id, "1010")) { methodAccount(biz.id, mid); if (was) renameMethodAccount(biz.id, mid, nameOf(was), nameOf(next)); }
  return { view: emitBusiness(biz), created };
}
/** Off the till and out of the settings; past payments keep its name, and its account stays in the books. */
export function deleteMethod(biz: BizRow, mid: string) {
  if (isStandard(mid)) throw conflict("standard_method", "A standard payment method can be switched off, not removed");
  const list = methodsOf(biz), was = list.find((m) => m.id === mid);
  if (!was) throw notFound("Payment method");
  if (was.removed) return;
  saveMethods(biz, list.map((m) => (m.id === mid ? { ...m, on: false, removed: true } : m)));
  emitBusiness(biz);
}
