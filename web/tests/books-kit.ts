// In-process fixtures for books tests: a temp database, one business with its chart and a controllable "now". Import this FIRST in a test file.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "delve-books-"));
process.on("exit", () => rmSync(process.env.DATA_DIR!, { recursive: true, force: true }));

const { all, get, run, tx } = await import("../src/server/db.ts");
// Exercise domain-level ownership checks against an adversarial mixed fixture as before.
// The HTTP suites separately exercise physical customer isolation and provisioning.
const { DatabaseSync } = await import("node:sqlite");
const { migrate, shared } = await import("../src/server/db.ts");
const fixture = new DatabaseSync(":memory:");
migrate(fixture);
shared().db = fixture;
const { insertBusiness } = await import("../src/server/provision.ts");
const { createOrder, addPayment } = await import("../src/server/orders.ts");
const ledger = { ...await import("../src/server/books/ledger.ts"), ...await import("../src/server/books/reverse.ts") };
import type { BizRow, StaffRow } from "../src/server/auth.ts";
import type { PaymentMethod } from "../src/lib/types.ts";
export { all, get, run, tx, ledger };
export const uuid = () => randomUUID();
/** Noon EAT on a day, as epoch ms. */
export const at = (day: string, hour = 12) => Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00+03:00`);

export interface Kit { biz: BizRow; staff: StaffRow; products: { id: string; price: number; name: string }[] }
export async function kit(vatRatePercent = 18, vertical: "restaurant" | "retail" = "retail"): Promise<Kit> {
  const { business, ownerId } = insertBusiness({ name: "Test", vertical, owner: { name: "Boss", username: "boss", pin: "123456" }, sampleData: true, vatRatePercent }, Date.now(), "unused", uuid(), uuid());
  return {
    biz: get<BizRow>("SELECT * FROM businesses WHERE id = ?", business.id)!, staff: get<StaffRow>("SELECT * FROM staff WHERE id = ?", ownerId)!,
    products: all<{ id: string; price: number; name: string }>("SELECT id, price, name FROM products WHERE businessId = ? ORDER BY name", business.id),
  };
}
export const setup = (k: Kit, from: string, balances: { code: string; amount: number }[] = [], now = Date.now(), yearEndMonth?: number) =>
  tx(() => ledger.setup(k.biz, k.staff, { from, balances, yearEndMonth }, now));
/** Make and fully pay a counter order on a day. `pays` overrides the payments. */
export function sell(k: Kit, day: string, qty = 1, pays?: { method: PaymentMethod; amount: number }[], product = k.products[0], hour = 12) {
  const now = at(day, hour), id = uuid();
  const o = tx(() => createOrder(k.biz, k.staff, { id, type: "counter", items: [{ id: uuid(), productId: product.id, qty }] } as never, now)).order;
  for (const p of pays ?? [{ method: "cash" as const, amount: o.total }]) tx(() => addPayment(k.biz, k.staff, id, { id: uuid(), ...p } as never, now));
  return o;
}
export const post = (k: Kit, day: string, lines: [string, number][], now = at("2026-12-31")) =>
  tx(() => ledger.postManual(k.biz, k.staff, { id: uuid(), date: day, memo: "test", lines: lines.map(([code, amount]) => ({ code, amount, note: undefined })) }, now)).entry;
export const bal = (k: Kit, code: string, asOf?: string) => ledger.balanceOf(k.biz.id, code, asOf);
/** Run fn and assert it throws an ApiError with this code. */
export function fails(code: string, fn: () => unknown) {
  assert.throws(fn, (e: { code?: string; message?: string }) => { assert.equal(e.code, code, e.message); return true; });
}
/** The invariant behind everything: every entry balances and the whole ledger nets to zero. */
export function assertBalanced(k: Kit) {
  assert.deepEqual(all("SELECT entryId, SUM(amount) s FROM entry_lines WHERE businessId = ? GROUP BY entryId HAVING s <> 0", k.biz.id), []);
}
