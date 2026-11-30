import { all, assertBalanced, at, bal, fails, get, kit, ledger, post, run, sell, setup, tx, uuid, type Kit } from "./books-kit.ts";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { vatOf } from "../src/lib/money.ts";
import { putAccount } from "../src/server/books/chart.ts";
import * as money from "../src/server/books/money.ts";
import * as sup from "../src/server/books/suppliers.ts";
import * as stock from "../src/server/books/stock.ts";

const NOW = at("2026-11-20"), DAY = "2026-11-10";
const OPEN = [{ code: "1000", amount: 5_000_000 }, { code: "1010", amount: 500_000 }];
async function ready(vat = 18) { const k = await kit(vat); setup(k, "2026-10-01", OPEN, NOW); return k; }
const close = (k: Kit, m = "2026-10") => run("INSERT INTO closed_months (businessId, month, closedAt, closedBy) VALUES (?, ?, 1, 'x')", k.biz.id, m);
/** Every account's balance, to compare before and after. */
const balances = (k: Kit) => Object.fromEntries([...ledger.movements(k.biz.id, "0000-01-01", "9999-12-31")].sort());
const reverse = (k: Kit, id: string, now = NOW) => tx(() => ledger.reverse(k.biz, k.staff, id, { id: uuid(), reason: "oops" }, now));
/** What changed in the ledger while fn ran. */
function delta(k: Kit, fn: () => unknown) {
  const a = balances(k); fn(); const b = balances(k);
  return Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].sort().map((c) => [c, (b[c] ?? 0) - (a[c] ?? 0)]).filter(([, n]) => n !== 0));
}
type In<T extends { parse: (v: never) => unknown }> = Partial<ReturnType<T["parse"]>> & Record<string, unknown>;
const pay = (k: Kit, b: In<typeof money.moneyBody>, now = NOW) => tx(() => money.postMoney(k.biz, k.staff, money.moneyBody.parse({ id: uuid(), kind: "out", date: DAY, account: "1010", memo: "m", ...b }), now));
const count = (k: Kit, b: In<typeof money.countBody>, now = NOW) => tx(() => money.postCount(k.biz, k.staff, money.countBody.parse({ id: uuid(), account: "1010", date: DAY, ...b }), now));
const supplier = (k: Kit, name = "Azam", id: string = uuid()) => tx(() => sup.putSupplier(k.biz, id, sup.supplierBody.parse({ name }), NOW)).view;
const bill = (k: Kit, b: In<typeof sup.billBody>, now = NOW) => tx(() => sup.postBill(k.biz, k.staff, sup.billBody.parse({ id: uuid(), number: uuid().slice(0, 8), date: DAY, code: "5000", ...b }), now));
const settle = (k: Kit, billId: string, b: In<typeof sup.paymentBody>, now = NOW) => tx(() => sup.payBill(k.biz, k.staff, billId, sup.paymentBody.parse({ id: uuid(), date: DAY, account: "1000", ...b }), now));
const item = (k: Kit, b: In<typeof stock.itemBody> = {}, id: string = uuid(), now = NOW) => tx(() => stock.putItem(k.biz, k.staff, id, stock.itemBody.parse({ name: "Rice", unit: "kg", ...b }), now)).view;
const move = (k: Kit, b: In<typeof stock.moveBody>, now = NOW) => tx(() => stock.postMove(k.biz, k.staff, stock.moveBody.parse({ id: uuid(), date: DAY, kind: "receive", ...b }), now)).move;
const shelf = (k: Kit, items: { itemId: string; qty: number }[], b: In<typeof stock.countBody> = {}, now = NOW) => tx(() => stock.postCount(k.biz, k.staff, stock.countBody.parse({ id: uuid(), date: DAY, items, ...b }), now));
const view = (k: Kit, asOf = "", now = NOW) => stock.stockView(k.biz, new URLSearchParams(asOf ? { asOf } : {}), now);
const of = (k: Kit, id: string, asOf = "", now = NOW) => view(k, asOf, now).items.find((i) => i.id === id)!;

describe("money", () => {
  it("out: cost, VAT to 2145, fee to 6300", async () => {
    const k = await ready();
    assert.deepEqual(delta(k, () => pay(k, { code: "6100", amount: 100_000 })), { 1010: -100_000, 6100: 100_000 });
    const vat = vatOf(59_001, 18);
    assert.deepEqual(delta(k, () => pay(k, { code: "6140", amount: 59_001, vat: true, fee: 700, account: "1031" })), { 1031: -59_701, 2145: vat, 6140: 59_001 - vat, 6300: 700 });
    assert.deepEqual(delta(k, () => pay(k, { code: "6300", amount: 900, fee: 100 })), { 1010: -1000, 6300: 1000 });
    assert.deepEqual(delta(k, () => pay(k, { code: "4090", amount: 11_800, vat: true })), { 1010: -11_800, 2140: 1_800, 4090: 10_000 });
    for (const code of ["1210", "1220", "2010", "2060", "2100", "2110", "2120", "2130", "2147", "2150", "2200", "3200"]) assert.deepEqual(delta(k, () => pay(k, { code, amount: 10 })), { 1010: -10, [code]: 10 });
    assertBalanced(k);
  });
  it("in: income with VAT to 2140, supplier refunds, capital, loans", async () => {
    const k = await ready();
    assert.deepEqual(delta(k, () => pay(k, { kind: "in", code: "4100", amount: 11_800, vat: true })), { 1010: 11_800, 2140: -1_800, 4100: -10_000 });
    assert.deepEqual(delta(k, () => pay(k, { kind: "in", code: "5000", amount: 11_800, vat: true })), { 1010: 11_800, 2145: -1_800, 5000: -10_000 });   // a supplier's refund gives back input VAT
    for (const code of ["5000", "6040", "6100", "6310", "1220", "2147", "2200", "3000"]) assert.deepEqual(delta(k, () => pay(k, { kind: "in", code, amount: 10 })), { 1010: 10, [code]: -10 });
    const e = pay(k, { kind: "in", code: "4100", amount: 118, vat: true }).entry;
    assert.deepEqual(e.lines.map((l) => [l.code, l.amount]), [["1010", 118], ["2140", -18], ["4100", -100]]);
    assert.equal(e.source, "money"); assertBalanced(k);
  });
  it("transfer: fee on the sender", async () => {
    const k = await ready();
    assert.deepEqual(delta(k, () => assert.equal(pay(k, { kind: "transfer", code: "1000", amount: 200_000, fee: 1_500 }).entry.source, "transfer")), { 1000: 200_000, 1010: -201_500, 6300: 1_500 });
    fails("invalid", () => pay(k, { kind: "transfer", code: "1010", amount: 1 }));
    fails("invalid", () => pay(k, { kind: "transfer", code: "1100", amount: 1 }));
    fails("invalid", () => pay(k, { kind: "transfer", code: "1000", amount: 1, vat: true }));
    fails("invalid", () => pay(k, { kind: "transfer", code: "1000", amount: 1, stock: [{ itemId: item(k).id, qty: 1, amount: 1 }] }));
    assertBalanced(k);
  });
  it("refuses blocked codes, bad VAT, bad dates and accounts that are not money; lists only what it accepts", async () => {
    const k = await ready(), before = balances(k);
    for (const code of ["1100", "1500", "1505", "2000", "2050", "2140", "2145", "3000", "3100", "4000", "4080", "4100", "4110", "5090", "6000", "6020", "6022", "6024", "6195", "6400", "7000", "1000", "1031", "9999"]) fails("invalid", () => pay(k, { code, amount: 10 }));
    for (const code of ["1100", "1510", "2000", "2050", "2100", "2110", "2120", "2130", "2140", "2145", "2150", "3100", "3200", "4000", "4080", "4090", "4110", "5090", "6000", "6195", "6400", "7000", "1000"]) fails("invalid", () => pay(k, { kind: "in", code, amount: 10 }));
    fails("invalid", () => pay(k, { code: "2010", amount: 10, vat: true }));
    fails("invalid", () => pay(k, { kind: "in", code: "3000", amount: 10, vat: true }));
    fails("invalid", () => pay(k, { kind: "in", code: "4100", amount: 10, fee: 1 }));
    fails("invalid", () => pay(k, { account: "6100", code: "6110", amount: 10 }));
    fails("invalid", () => pay(k, { code: "6100", amount: 10, date: "2026-11-21" }));
    fails("invalid", () => pay(k, { code: "6100", amount: 10, date: "2026-09-30" }));
    close(k); fails("month_closed", () => pay(k, { code: "6100", amount: 10, date: "2026-10-31" }));
    assert.deepEqual(balances(k), before);
    tx(() => putAccount(k.biz, "6165", { name: "Decor", line: "ADMIN_EXPENSES" })); tx(() => putAccount(k.biz, "6165", { name: "Decor", active: false }));
    fails("invalid", () => pay(k, { code: "6165", amount: 10 }));
    const v = money.moneyView(k.biz), codes = (l: { code: string }[]) => l.map((x) => x.code);
    for (const [kind, list] of [["out", v.outCodes], ["in", v.inCodes]] as const) for (const code of codes(list)) pay(k, { kind, code, amount: 1 });
    assert.ok(!codes(v.outCodes).includes("6165") && codes(v.outCodes).includes("4090") && !codes(v.inCodes).includes("4090"));
    for (const f of [{ amount: 0 }, { memo: " " }, { fee: -1 }, { amount: 1.5 }]) assert.equal(money.moneyBody.safeParse({ id: uuid(), kind: "out", date: DAY, account: "1010", code: "6100", amount: 5, memo: "m", ...f }).success, false);
    const n = await ready(0); fails("invalid", () => pay(n, { code: "6100", amount: 10, vat: true }));
    run("UPDATE businesses SET vatRatePercent = 18 WHERE id = ?", n.biz.id);      // read fresh, not from the sign-in row
    assert.equal(delta(n, () => pay(n, { code: "6100", amount: 118, vat: true }))["2145"], 18);
    const u = await kit(); fails("books_not_set_up", () => pay(u, { code: "6100", amount: 10 })); fails("books_not_set_up", () => money.moneyView(u.biz));
    assertBalanced(k);
  });
  it("is idempotent, even once the state has moved on, and tenant-safe", async () => {
    const k = await ready(), o = await ready(), id = uuid();
    assert.equal(pay(k, { id, code: "6100", amount: 10, date: "2026-10-05" }).created, true);
    const before = balances(k); close(k); tx(() => putAccount(k.biz, "6100", { name: "Rent", active: false }));
    const again = pay(k, { id, code: "6100", amount: 10, date: "2026-10-05" });
    assert.equal(again.created, false); assert.equal(again.entry.id, id); assert.deepEqual(balances(k), before);
    fails("id_conflict", () => pay(o, { id, code: "6110", amount: 10 }));
    assert.equal(money.moneyView(o.biz).recent.length, 0); assert.equal(money.moneyView(k.biz).recent.length, 1);
    reverse(k, pay(k, { code: "6110", amount: 25, fee: 5 }).entry.id); assert.deepEqual(balances(k), before);
    assertBalanced(k); assertBalanced(o);
  });
});

describe("counting money", () => {
  it("posts the difference at that date and reverses", async () => {
    const k = await ready(), before = balances(k);
    pay(k, { code: "6100", amount: 1_000, date: "2026-11-12" });                     // after the count day: not expected then
    const mid = balances(k), id = uuid();
    let c!: ReturnType<typeof count>["count"];
    assert.deepEqual(delta(k, () => { c = count(k, { id, counted: 499_400, note: "till" }).count; }), { 1010: -600, 6195: 600 });
    assert.deepEqual([c.expected, c.counted, c.difference, c.note, c.staffName], [500_000, 499_400, -600, "till", "Boss"]);
    assert.equal(count(k, { id, counted: 1 }).created, false);
    fails("invalid", () => count(k, { counted: 5, date: "2026-11-09" }));
    assert.equal(money.moneyView(k.biz).accounts.find((a) => a.code === "1010")!.lastCount!.id, id);
    reverse(k, id); assert.deepEqual(balances(k), mid); assert.equal(get("SELECT 1 FROM money_counts WHERE businessId = ?", k.biz.id), undefined);
    assert.deepEqual(delta(k, () => count(k, { counted: 500_250 })), { 1010: 250, 6195: -250 });
    assert.deepEqual(delta(k, () => count(k, { account: "1000", counted: 4_999_000 })), { 1000: -1_000, 6300: 1_000 });
    assert.deepEqual(delta(k, () => count(k, { account: "1031", counted: -40 })), { 1031: -40, 6300: 40 });
    fails("invalid", () => count(k, { account: "1020", counted: -1 })); fails("invalid", () => count(k, { account: "1100", counted: 1 }));
    assert.notDeepEqual(balances(k), before); assertBalanced(k);
  });
  it("no difference posts nothing but keeps the date rules; tenant-safe", async () => {
    const k = await ready(), o = await ready(), id = uuid();
    assert.deepEqual(delta(k, () => assert.equal(count(k, { id, counted: 500_000 }).count.difference, 0)), {});
    assert.equal(get<{ e: null }>("SELECT entryId e FROM money_counts WHERE id = ?", id)!.e, null);
    assert.deepEqual(delta(k, () => assert.equal(count(k, { counted: 499_000 }).count.expected, 500_000)), { 1010: -1_000, 6195: 1_000 });   // counted again the same day: matched, then short
    const last = uuid(); assert.deepEqual(delta(k, () => assert.equal(count(k, { id: last, counted: 499_000 }).count.difference, 0)), {});   // compared with the books as corrected
    assert.equal(money.moneyView(k.biz).accounts.find((a) => a.code === "1010")!.lastCount!.id, last);
    assert.equal(count(k, { id, counted: 500_000 }).created, false); assert.equal(all("SELECT 1 FROM money_counts WHERE businessId = ?", k.biz.id).length, 3);
    fails("invalid", () => count(k, { counted: 500_000, date: "2026-11-21" })); fails("invalid", () => count(k, { counted: 500_000, date: "2026-09-30" }));
    fails("id_conflict", () => count(o, { id, counted: 500_000 }));
    close(o); fails("month_closed", () => count(o, { counted: 500_000, date: "2026-10-31" }));
    const u = await kit(); fails("books_not_set_up", () => count(u, { counted: 0 }));
    assertBalanced(k);
  });
});

describe("suppliers and bills", () => {
  it("posts, pays, and reverses back to where it started", async () => {
    const k = await ready(), s = supplier(k), before = balances(k), id = uuid();
    assert.deepEqual(delta(k, () => bill(k, { id, supplierId: s.id, amount: 118_000, vat: true, dueDate: "2026-11-15", number: "A1" })), { 2000: -118_000, 2145: 18_000, 5000: 100_000 });
    const mid = balances(k);
    let b = settle(k, id, { amount: 50_000 }).bill; const p = b.payments[0];
    assert.deepEqual([b.paid, b.owed, b.vat, b.opening, b.entryId, p.account], [50_000, 68_000, 18_000, false, id, "1000"]);
    assert.equal(bal(k, "2000"), -68_000); assert.equal(bal(k, "1000"), 4_950_000);
    fails("overpay", () => settle(k, id, { amount: 68_001 }));
    fails("invalid", () => settle(k, id, { amount: 1, date: "2026-11-09" })); fails("invalid", () => settle(k, id, { amount: 1, date: "2026-11-21" })); fails("invalid", () => settle(k, id, { amount: 1, account: "6100" }));
    fails("not_reversible", () => reverse(k, id));
    reverse(k, p.entryId); assert.deepEqual(balances(k), mid);
    b = settle(k, id, { amount: 118_000 }).bill; assert.equal(b.owed, 0);
    fails("overpay", () => settle(k, id, { amount: 1 }));
    assert.equal(sup.suppliersView(k.biz, NOW).bills.length, 1); assert.equal(sup.suppliersView(k.biz, NOW).aging.total, 0);
    reverse(k, b.payments[0].entryId); reverse(k, id);
    assert.deepEqual(balances(k), before); assert.equal(sup.suppliersView(k.biz, NOW).bills.length, 0);
    fails("id_conflict", () => bill(k, { id, supplierId: s.id, amount: 118_000, number: "A1" }));     // a late retry must not bring it back
    bill(k, { supplierId: s.id, amount: 5, number: "A1" }); assertBalanced(k);
  });
  it("refuses duplicates, wrong codes, dates, other tenants; replays", async () => {
    const k = await ready(), o = await ready(), s = supplier(k), id = uuid(), pid = uuid(), x = supplier(o);
    bill(k, { id, supplierId: s.id, amount: 1_000, number: "INV-1", date: "2026-10-20" });
    settle(k, id, { id: pid, amount: 400, date: "2026-10-21" });
    fails("duplicate_bill", () => bill(k, { supplierId: s.id, amount: 5, number: "inv-1" }));
    bill(k, { supplierId: supplier(k, "Other").id, amount: 5, number: "INV-1" });
    for (const code of ["1100", "1010", "1200", "1505", "2000", "3200", "4000", "5090", "6000", "6020", "6022", "6024", "6195", "6400", "7000", "9999"]) fails("invalid", () => bill(k, { supplierId: s.id, amount: 5, code }));
    for (const b of sup.suppliersView(k.biz, NOW).billCodes) bill(k, { supplierId: s.id, amount: 5, code: b.code });
    assert.deepEqual(delta(k, () => bill(k, { supplierId: s.id, amount: 118, code: "1520", vat: true })), { 1520: 100, 2000: -118, 2145: 18 });
    fails("invalid", () => bill(k, { supplierId: s.id, amount: 5, date: "2026-09-30" })); fails("invalid", () => bill(k, { supplierId: s.id, amount: 5, date: "2026-11-21" })); fails("invalid", () => bill(k, { supplierId: s.id, amount: 5, dueDate: "2026-11-09" }));
    close(k);
    fails("month_closed", () => bill(k, { supplierId: s.id, amount: 5, date: "2026-10-20" })); fails("month_closed", () => settle(k, id, { amount: 5, date: "2026-10-22" }));
    fails("month_closed", () => reverse(k, pid));
    const before = balances(k);
    assert.equal(bill(k, { id, supplierId: s.id, amount: 1_000, number: "INV-1", date: "2026-10-20" }).created, false);
    assert.equal(settle(k, id, { id: pid, amount: 400, date: "2026-10-21" }).created, false); assert.deepEqual(balances(k), before);
    fails("not_found", () => bill(o, { supplierId: s.id, amount: 5 })); fails("id_conflict", () => bill(o, { id, supplierId: x.id, amount: 5 }));
    fails("not_found", () => settle(o, id, { amount: 5 })); fails("id_conflict", () => settle(o, id, { id: pid, amount: 5 })); fails("not_found", () => sup.deleteBill(o.biz, id));
    fails("id_conflict", () => supplier(o, "Steal", s.id)); assert.equal(sup.suppliersView(o.biz, NOW).bills.length, 0);
    tx(() => sup.putSupplier(k.biz, s.id, { name: "Azam", phone: undefined, tin: undefined, active: false }, NOW)); fails("invalid", () => bill(k, { supplierId: s.id, amount: 5 }));
    const n = await ready(0); fails("invalid", () => bill(n, { supplierId: supplier(n).id, amount: 118, vat: true }));
    assertBalanced(k); assertBalanced(o);
  });
  it("opening bills, aging and overdue", async () => {
    const k = await kit(); setup(k, "2026-10-01", [...OPEN, { code: "2000", amount: 900 }], NOW);
    const s = supplier(k), id = uuid();
    assert.deepEqual(delta(k, () => bill(k, { id, supplierId: s.id, amount: 900, opening: true, date: "2026-08-01", dueDate: "2026-11-20", number: "O1" })), {});
    fails("invalid", () => bill(k, { supplierId: s.id, amount: 1, opening: true, date: "2026-10-01" }));
    fails("invalid", () => bill(k, { supplierId: s.id, amount: 1, opening: true, date: "2026-08-01", vat: true }));
    bill(k, { supplierId: s.id, amount: 100, date: "2026-10-21", dueDate: "2026-11-19" }); bill(k, { supplierId: s.id, amount: 70, date: "2026-10-20" }); bill(k, { supplierId: s.id, amount: 30, date: NOW_DAY });
    const v = sup.suppliersView(k.biz, NOW);
    assert.deepEqual(v.aging, { d30: 130, d60: 70, d90: 0, over: 900, total: 1_100 }); assert.equal(v.ledger, v.aging.total);
    assert.deepEqual([v.suppliers[0].owed, v.suppliers[0].overdue], [1_100, 100]); assert.deepEqual(v.bills.map((b) => b.date), [NOW_DAY, "2026-10-21", "2026-10-20", "2026-08-01"]);
    fails("invalid", () => settle(k, id, { amount: 1, date: "2026-09-30" }));
    assert.deepEqual(delta(k, () => settle(k, id, { amount: 900 })), { 1000: -900, 2000: 900 });
    fails("not_reversible", () => tx(() => sup.deleteBill(k.biz, id)));
    reverse(k, sup.suppliersView(k.biz, NOW).bills.find((b) => b.id === id)!.payments[0].entryId);
    assert.deepEqual(delta(k, () => tx(() => sup.deleteBill(k.biz, id))), {});
    fails("not_reversible", () => tx(() => sup.deleteBill(k.biz, sup.suppliersView(k.biz, NOW).bills[0].id)));
    assertBalanced(k);
  });
});
const NOW_DAY = "2026-11-20";

describe("stock", () => {
  it("receives with a purchase or bill at net cost, averages, and gives the cost back on reversal", async () => {
    const k = await ready(), i = item(k), j = item(k, { name: "Sugar", cost: 70 }), before = balances(k);
    const p = pay(k, { code: "5000", amount: 35_400, vat: true, stock: [{ itemId: i.id, qty: 10_000, amount: 11_800 }, { itemId: j.id, qty: 3_000, amount: 100 }] }).entry;
    assert.deepEqual([of(k, i.id).onHand, of(k, i.id).cost, of(k, i.id).value], [10_000, 1_000, 10_000]);
    assert.equal(of(k, j.id).cost, 28);                                             // 100 less 15 VAT = 85 for 3
    const b = bill(k, { supplierId: supplier(k).id, amount: 6_000, stock: [{ itemId: i.id, qty: 5_000, amount: 6_000 }] }).bill;
    assert.deepEqual([of(k, i.id).onHand, of(k, i.id).cost], [15_000, 1_067]);       // (10 x 1000 + 5 x 1200) / 15 = 1066.67
    assert.equal(bal(k, "1100"), 0);                                                // periodic: purchases are cost of sales until counted
    reverse(k, b.entryId!); assert.deepEqual([of(k, i.id).onHand, of(k, i.id).cost], [10_000, 1_000]);
    reverse(k, p.id); assert.deepEqual([of(k, i.id).onHand, of(k, i.id).cost, of(k, j.id).cost], [0, 0, 70]);
    assert.deepEqual(balances(k), before); assert.equal(view(k).moves.length, 0);
    const bad = (s: { itemId: string; qty: number; amount: number }[], x = {}) => pay(k, { code: "5000", amount: 100, stock: s, ...x });
    fails("invalid", () => bad([{ itemId: i.id, qty: 1_000, amount: 60 }, { itemId: j.id, qty: 1_000, amount: 41 }])); fails("invalid", () => bad([{ itemId: i.id, qty: 1_000, amount: 5 }, { itemId: i.id, qty: 1_000, amount: 5 }]));
    fails("not_found", () => bad([{ itemId: uuid(), qty: 1, amount: 1 }])); fails("invalid", () => bad([{ itemId: i.id, qty: 1_000, amount: 5 }], { kind: "in" }));
    assert.deepEqual(balances(k), before);                                          // the whole purchase is refused, not half of it
    const id = uuid(), s = [{ itemId: i.id, qty: 1_000, amount: 5 }];
    bad(s, { id }); bad(s, { id }); assert.equal(of(k, i.id).onHand, 1_000); assertBalanced(k);
  });
  it("moves by hand: receive, waste, use, delete", async () => {
    const k = await ready(), o = await ready(), i = item(k, { cost: 100, reorder: 2_000 }), before = balances(k);
    assert.equal(of(k, i.id).low, true);
    const a = move(k, { itemId: i.id, qty: 4_000 });                                 // no cost: average stands
    const b = move(k, { itemId: i.id, qty: 4_000, cost: 201, date: "2026-11-11" }); assert.equal(of(k, i.id).cost, 151);   // 150.5 rounds up
    fails("not_enough", () => move(k, { itemId: i.id, kind: "use", qty: 8_001, date: "2026-11-12" })); fails("not_enough", () => move(k, { itemId: i.id, kind: "use", qty: 4_001 }));
    const w = move(k, { itemId: i.id, kind: "waste", qty: 5_000, date: "2026-11-12", note: "rot" }); assert.equal(w.qty, -5_000);
    assert.equal(of(k, i.id).onHand, 3_000); assert.equal(of(k, i.id, DAY).onHand, 4_000); assert.equal(of(k, i.id).low, false);
    fails("not_enough", () => tx(() => stock.deleteMove(k.biz, b.id))); tx(() => stock.deleteMove(k.biz, w.id));
    tx(() => stock.deleteMove(k.biz, b.id)); assert.deepEqual([of(k, i.id).onHand, of(k, i.id).cost], [4_000, 100]);
    fails("invalid", () => move(k, { itemId: i.id, qty: 1, date: "2026-11-21" })); fails("invalid", () => move(k, { itemId: i.id, qty: 1, date: "2026-09-30" })); fails("invalid", () => move(k, { itemId: i.id, qty: 1, kind: "use", cost: 5 }));
    const p = pay(k, { code: "5000", amount: 50, stock: [{ itemId: i.id, qty: 1_000, amount: 50 }] }).entry;
    fails("not_reversible", () => tx(() => stock.deleteMove(k.biz, get<{ id: string }>("SELECT id FROM stock_moves WHERE entryId = ?", p.id)!.id))); reverse(k, p.id);
    const id = uuid(); move(k, { id, itemId: i.id, qty: 500, date: "2026-10-02" }); close(k);
    assert.equal(move(k, { id, itemId: i.id, qty: 500, date: "2026-10-02" }).id, id); assert.equal(of(k, i.id).onHand, 4_500);
    fails("month_closed", () => tx(() => stock.deleteMove(k.biz, id))); fails("month_closed", () => move(k, { itemId: i.id, qty: 1, date: "2026-10-02" }));
    fails("not_found", () => move(o, { itemId: i.id, qty: 1 })); fails("id_conflict", () => move(o, { id, itemId: item(o).id, qty: 1 })); fails("not_found", () => stock.deleteMove(o.biz, a.id)); fails("id_conflict", () => item(o, {}, i.id));
    assert.deepEqual(balances(k), before); assertBalanced(k);
  });
  it("a typed-in cost is not undone by reversing an older receipt", async () => {
    const k = await ready(), i = item(k, { cost: 10 });
    const m = move(k, { itemId: i.id, qty: 1_000, cost: 20 }); item(k, { cost: 33 }, i.id);
    tx(() => stock.deleteMove(k.biz, m.id)); assert.equal(of(k, i.id).cost, 33);
  });
  it("linked sales, and re-linking freezes what was sold", async () => {
    const k = await ready(), o = await ready(), [p, r] = k.products, id = uuid();
    sell(k, "2026-11-01", 7, undefined, p);                                          // before linking: not counted
    item(k, { productId: p.id, perSale: 250 }, id, at("2026-11-02")); move(k, { itemId: id, qty: 10_000, date: "2026-11-02" });
    sell(k, "2026-11-03", 4, undefined, p); sell(k, "2026-11-05", 2, undefined, p); sell(k, "2026-11-05", 9, undefined, r);
    const open = sell(k, "2026-11-05", 1, [], p); assert.equal(open.status, "open");
    assert.deepEqual([of(k, id, "2026-11-02").onHand, of(k, id, "2026-11-03").onHand, of(k, id).onHand], [10_000, 9_000, 8_500]);
    run("UPDATE order_items SET voided = 1 WHERE orderId IN (SELECT id FROM orders WHERE businessId = ? AND closedAt = ?)", k.biz.id, at("2026-11-03")); assert.equal(of(k, id).onHand, 9_500);
    run("UPDATE order_items SET voided = 0 WHERE businessId = ?", k.biz.id);
    item(k, { name: "Basmati", productId: p.id, perSale: 250 }, id, at("2026-11-06")); assert.equal(view(k).moves.length, 1);   // a rename freezes nothing
    item(k, { productId: p.id, perSale: 500 }, id, at("2026-11-06"));
    assert.deepEqual(all<{ qty: number; date: string }>("SELECT qty, date FROM stock_moves WHERE itemId = ? AND kind = 'sold' ORDER BY date", id).map((m) => [m.qty, m.date]), [[-1_000, "2026-11-03"], [-500, "2026-11-05"]]);
    assert.deepEqual(view(k).moves.map((m) => m.kind), ["receive"]); assert.deepEqual([of(k, id, "2026-11-03").onHand, of(k, id).onHand], [9_000, 8_500]);   // history no longer depends on the link
    sell(k, "2026-11-07", 1, undefined, p); assert.equal(of(k, id).onHand, 8_000);
    item(k, { productId: r.id, perSale: 500 }, id, at("2026-11-08")); sell(k, "2026-11-08", 1, undefined, p, 13); sell(k, "2026-11-08", 2, undefined, r, 13); assert.equal(of(k, id).onHand, 7_000);
    fails("product_linked", () => item(k, { productId: r.id })); const late = item(k, { productId: p.id, name: "Other" }, uuid(), at("2026-11-09")); assert.equal(of(k, late.id).onHand, 0);   // the sale on the 8th came before this link
    fails("not_found", () => item(k, { productId: o.products[0].id })); run("UPDATE products SET active = 0 WHERE id = ?", k.products[2].id); fails("not_found", () => item(k, { productId: k.products[2].id }));
    item(k, {}, id, at("2026-11-09")); sell(k, "2026-11-10", 5, undefined, r); assert.equal(of(k, id).onHand, 7_000); assert.equal(of(k, id).productId, undefined);
    fails("has_stock", () => item(k, { active: false }, id)); move(k, { itemId: id, kind: "use", qty: 7_000, date: NOW_DAY });
    assert.equal(item(k, { active: false }, id).active, false); fails("invalid", () => move(k, { itemId: id, qty: 1 })); assertBalanced(k);
  });
  it("oversold items go negative and the next receipt sets the cost", async () => {
    const k = await ready(), p = k.products[0], id = uuid();
    item(k, { productId: p.id, cost: 500 }, id, at("2026-11-01")); sell(k, "2026-11-02", 2, undefined, p);
    assert.deepEqual([of(k, id).onHand, of(k, id).value], [-2_000, 0]);
    move(k, { itemId: id, qty: 5_000, cost: 900 }); assert.deepEqual([of(k, id).onHand, of(k, id).cost], [3_000, 900]);
    tx(() => stock.putItem(k.biz, k.staff, id, { name: "x", unit: "kg", cost: 900_000_000, productId: p.id }, NOW)); move(k, { itemId: id, qty: 1_000_000_000, cost: 900_000_001 });
    assert.equal(of(k, id).cost, 900_000_001);                                      // exact past 2^53
  });
  it("a count sets 1100 to quantity x average cost, leaves the rest alone, and reverses", async () => {
    const k = await ready(), a = item(k, { cost: 1_000 }), b = item(k, { name: "Sugar", cost: 333 });
    move(k, { itemId: a.id, qty: 10_000 }); move(k, { itemId: b.id, qty: 4_500 });
    const before = balances(k), id = uuid();
    let c!: ReturnType<typeof shelf>;
    assert.deepEqual(delta(k, () => { c = shelf(k, [{ itemId: a.id, qty: 9_200 }], { id, note: "month end" }); }), { 1100: 10_699, 5090: -10_699 });   // 9,200 + round(1,498.5)
    assert.deepEqual([c.count.value, c.count.adjustment, c.count.lines], [10_699, 10_699, [{ itemId: a.id, expected: 10_000, counted: 9_200 }]]);
    assert.deepEqual([of(k, a.id).onHand, of(k, b.id).onHand], [9_200, 4_500]); assert.deepEqual([view(k).value, view(k).ledger], [10_699, 10_699]);
    const again = shelf(k, [{ itemId: a.id, qty: 9_200 }], { id }); assert.equal(again.created, false); assert.deepEqual(again.count, c.count);
    fails("invalid", () => shelf(k, [{ itemId: a.id, qty: 1 }], { date: "2026-11-09" }));
    fails("not_reversible", () => tx(() => stock.deleteMove(k.biz, view(k).moves.find((m) => m.kind === "count")!.id)));
    reverse(k, id); assert.deepEqual(balances(k), before); assert.equal(of(k, a.id).onHand, 10_000); assert.deepEqual(view(k).counts, []);
    assert.deepEqual(delta(k, () => shelf(k, [{ itemId: a.id, qty: 0 }, { itemId: b.id, qty: 4_500 }])), { 1100: 1_499, 5090: -1_499 });
    assert.deepEqual(delta(k, () => shelf(k, [{ itemId: b.id, qty: 1_000 }], { date: "2026-11-12" })), { 1100: -1_166, 5090: 1_166 });
    assert.deepEqual(view(k).counts.map((x) => [x.date, x.value, x.adjustment]), [["2026-11-12", 333, -1_166], [DAY, 1_499, 1_499]]);
    assert.deepEqual(delta(k, () => shelf(k, [{ itemId: b.id, qty: 1_000 }], { date: "2026-11-13" })), {}); assert.equal(view(k).counts[0].adjustment, 0); assertBalanced(k);
  });
  it("stock can be counted again the same day; each count keeps and reverses its own", async () => {
    const k = await ready(), a = item(k, { cost: 100 }), b = item(k, { name: "Sugar", cost: 10 }), first = uuid(), second = uuid(); move(k, { itemId: a.id, qty: 5_000 }); move(k, { itemId: b.id, qty: 5_000 });
    assert.deepEqual(delta(k, () => shelf(k, [{ itemId: a.id, qty: 5_000 }, { itemId: b.id, qty: 4_000 }], { id: first })), { 1100: 540, 5090: -540 });
    assert.deepEqual(delta(k, () => shelf(k, [{ itemId: a.id, qty: 3_000 }, { itemId: b.id, qty: 4_000 }], { id: second })), { 1100: -200, 5090: 200 });
    assert.deepEqual(shelf(k, [{ itemId: a.id, qty: 5_000 }, { itemId: b.id, qty: 4_000 }], { id: first }).count.lines, [{ itemId: a.id, expected: 5_000, counted: 5_000 }, { itemId: b.id, expected: 5_000, counted: 4_000 }]);
    assert.deepEqual(shelf(k, [{ itemId: a.id, qty: 3_000 }], { id: second }).count.lines, [{ itemId: a.id, expected: 5_000, counted: 3_000 }]);
    assert.deepEqual(view(k).counts.map((c) => [c.id, c.entryId, c.value, c.adjustment]), [[second, second, 340, -200], [first, first, 540, 540]]);
    assert.deepEqual(view(k).moves.map((m) => [m.kind, m.qty, m.entryId]), [["count", -2_000, second], ["count", -1_000, first], ["receive", 5_000, undefined], ["receive", 5_000, undefined]]);
    fails("not_reversible", () => reverse(k, first)); reverse(k, second); assert.equal(bal(k, "1100"), 540); assert.deepEqual([of(k, a.id).onHand, of(k, b.id).onHand], [5_000, 4_000]);
    reverse(k, first); assert.equal(bal(k, "1100"), 0); assert.equal(of(k, b.id).onHand, 5_000);
    shelf(k, [{ itemId: a.id, qty: 5_000 }]); const same = shelf(k, [{ itemId: a.id, qty: 5_000 }]).count; assert.deepEqual([same.value, same.adjustment, same.entryId], [550, 0, undefined]);
    const many = Array.from({ length: 1001 }, () => ({ itemId: uuid(), qty: 1 })), ok = (n: number) => stock.countBody.safeParse({ id: uuid(), date: DAY, items: many.slice(0, n) }).success;
    assert.deepEqual([ok(1000), ok(1001)], [true, false]); assertBalanced(k);
  });
  it("a back-dated count leaves later moves and sales standing; opening stock unwinds through 5090", async () => {
    const k = await kit(); setup(k, "2026-10-01", [...OPEN, { code: "1100", amount: 8_000 }], NOW);
    const p = k.products[0], id = uuid(); item(k, { cost: 100, productId: p.id }, id, at("2026-10-01"));
    move(k, { itemId: id, qty: 50_000, date: "2026-10-01" }); sell(k, "2026-10-31", 5, undefined, p); sell(k, "2026-11-02", 3, undefined, p); move(k, { itemId: id, qty: 2_000, date: "2026-11-03" });
    const c = shelf(k, [{ itemId: id, qty: 44_000 }], { date: "2026-10-31" }).count;
    assert.equal(c.lines[0].expected, 45_000); assert.equal(of(k, id, "2026-10-31").onHand, 44_000); assert.equal(of(k, id).onHand, 43_000);
    assert.equal(bal(k, "1100"), 4_400); assert.equal(bal(k, "5090"), 3_600); assertBalanced(k);
  });
  it("count refusals: duplicates, dates, closed months, other tenants", async () => {
    const k = await ready(), o = await ready(), i = item(k), id = uuid(); move(k, { itemId: i.id, qty: 1_000, cost: 5 });
    fails("invalid", () => shelf(k, [{ itemId: i.id, qty: 1 }, { itemId: i.id, qty: 2 }])); fails("invalid", () => shelf(k, [{ itemId: i.id, qty: 1 }], { date: "2026-11-21" })); fails("invalid", () => shelf(k, [{ itemId: i.id, qty: 1 }], { date: "2026-09-30" }));
    fails("not_found", () => shelf(o, [{ itemId: i.id, qty: 1 }])); shelf(k, [{ itemId: i.id, qty: 1_000 }], { id }); fails("id_conflict", () => shelf(o, [{ itemId: item(o).id, qty: 1 }], { id }));
    close(o); fails("month_closed", () => shelf(o, [{ itemId: item(o).id, qty: 0 }], { date: "2026-10-31" }));
    assert.equal(view(o).value, 0); assert.equal(view(o).moves.length, 0);
    post(k, "2026-11-15", [["1100", -5], ["6150", 5]], NOW);                          // a manual write-off is put right by the next count
    assert.deepEqual(delta(k, () => shelf(k, [{ itemId: i.id, qty: 1_000 }], { date: "2026-11-16" })), { 1100: 5, 5090: -5 });
    const u = await kit(); fails("books_not_set_up", () => view(u)); fails("books_not_set_up", () => item(u)); fails("books_not_set_up", () => supplier(u));
    assert.equal(all("SELECT 1 FROM events WHERE businessId = ? AND entity NOT IN ('order','product','category','table','staff','business')", k.biz.id).length, 0); assertBalanced(k);
  });
});
