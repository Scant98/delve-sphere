// Sales correction and the books over several days: closed months, declared VAT, and payments taken on another day than the sale.
import { all, at, get, kit, run, setup, tx, uuid, type Kit } from "./books-kit.ts";
import { before, it } from "node:test";
import assert from "node:assert/strict";
const { cancelSale, correctPayments } = await import("../src/server/corrections.ts");
const { createOrder, addPayment, loadOrder } = await import("../src/server/orders.ts");
const { parseTime, summary } = await import("../src/server/reports.ts");

let k: Kit;
const code = (e: unknown) => (e as { code: string }).code;
/** Pay part on one day and the rest on another. */
function sale(days: [string, "cash" | "card"][]) {
  const id = uuid(), p = k.products[0];
  tx(() => createOrder(k.biz, k.staff, { id, type: "counter", items: [{ id: uuid(), productId: p.id, qty: 2 }] } as never, at(days[0][0])));
  days.forEach(([day, method], i) => tx(() => addPayment(k.biz, k.staff, id, { id: uuid(), method, amount: i < days.length - 1 ? 1 : 2 * p.price - days.length + 1 } as never, at(day))));
  return loadOrder(k.biz.id, id)!;
}
const lines = (day: string) => Object.fromEntries(all<{ code: string; amount: number }>("SELECT l.code, l.amount FROM entries e JOIN entry_lines l ON l.entryId = e.id WHERE e.businessId = ? AND e.ref = ?", k.biz.id, `S-${day}`).map((l) => [l.code, l.amount]));
const net = () => get<{ s: number }>("SELECT COALESCE(SUM(amount), 0) s FROM entry_lines WHERE businessId = ?", k.biz.id)!.s;
const body = (o: { updatedAt: number }) => ({ id: uuid(), reason: "wrong", seen: o.updatedAt });
before(async () => { k = await kit(); setup(k, "2026-05-01", [], at("2026-05-01")); });

it("an old day is corrected on that day, not today", () => {
  const o = sale([["2026-06-10", "card"]]), was = lines("2026-06-10"), now = at("2026-07-20");
  tx(() => correctPayments(k.biz, k.staff, o.id, { ...body(o), payments: [{ id: o.payments[0].id, method: "cash", amount: o.total, reference: undefined }] }, now));
  const is = lines("2026-06-10"); assert.equal(is["1000"] ?? is["1010"], o.total); assert.equal(Object.values(is).reduce((a, b) => a + b, 0), 0); assert.notDeepEqual(is, was);
  assert.deepEqual(lines("2026-07-20"), {}); assert.equal(summary(k.biz, new URLSearchParams({ from: "2026-06-10" }), now).byMethod.cash, o.total);
  assert.equal(parseTime("2026-06-10", false) < o.closedAt!, true);
});
it("a bill paid over two days: cancelling clears both", () => {
  const o = sale([["2026-06-12", "cash"], ["2026-06-13", "card"]]); assert.ok(Object.keys(lines("2026-06-12")).length);
  tx(() => cancelSale(k.biz, k.staff, o.id, body(o), at("2026-07-20")));
  assert.deepEqual(lines("2026-06-12"), {}); assert.deepEqual(lines("2026-06-13"), {}); assert.equal(net(), 0);
});
it("a payment split off belongs to the day of the one it came from, also when one new payment replaces two days", () => {
  const p = k.products[0], id = uuid(), total = 2 * p.price, mon = Math.floor(total * 0.6);
  tx(() => createOrder(k.biz, k.staff, { id, type: "counter", items: [{ id: uuid(), productId: p.id, qty: 2 }] } as never, at("2026-06-15")));
  for (const [day, amount] of [["2026-06-15", mon], ["2026-06-16", total - mon]] as const) tx(() => addPayment(k.biz, k.staff, id, { id: uuid(), method: "cash", amount } as never, at(day)));
  const o = loadOrder(k.biz.id, id)!, taken = (day: string) => all<{ s: number }>("SELECT COALESCE(SUM(amount), 0) s FROM payments WHERE orderId = ? AND createdAt = ?", id, at(day))[0].s;
  const card = Math.floor(mon / 3), split = [{ id: o.payments[0].id, method: "cash", amount: mon - card, reference: undefined }, { id: o.payments[1].id, method: "cash", amount: total - mon, reference: undefined }, { id: undefined, method: "card", amount: card, reference: undefined }];
  const r = tx(() => correctPayments(k.biz, k.staff, id, { ...body(o), payments: split }, at("2026-07-20")));
  assert.deepEqual([taken("2026-06-15"), taken("2026-06-16")], [mon, total - mon]); assert.equal(lines("2026-06-15")["1040"], card); assert.equal(lines("2026-06-16")["1040"], undefined);
  const one = tx(() => correctPayments(k.biz, k.staff, id, { ...body(r), payments: [{ id: undefined, method: "card", amount: total, reference: undefined }] }, at("2026-07-21")));
  assert.deepEqual([one.payments.length, taken("2026-06-15"), taken("2026-06-16"), one.paid], [2, mon, total - mon, total]);
  tx(() => cancelSale(k.biz, k.staff, id, body(one), at("2026-07-22"))); assert.deepEqual(lines("2026-06-15"), {}); assert.deepEqual(lines("2026-06-16"), {});
});
it("nothing changes in a closed month, also when only a part-payment lies in it", () => {
  const o = sale([["2026-06-30", "cash"], ["2026-07-01", "card"]]);
  run("INSERT INTO closed_months (businessId, month, closedAt, closedBy) VALUES (?,?,?,?)", k.biz.id, "2026-06", at("2026-07-05"), k.staff.id);
  assert.throws(() => tx(() => cancelSale(k.biz, k.staff, o.id, body(o), at("2026-07-20"))), (e) => code(e) === "month_closed");
  assert.deepEqual(loadOrder(k.biz.id, o.id), o);
  run("DELETE FROM closed_months WHERE businessId = ?", k.biz.id);
  tx(() => cancelSale(k.biz, k.staff, o.id, body(o), at("2026-07-20"))); assert.equal(net(), 0);
});
