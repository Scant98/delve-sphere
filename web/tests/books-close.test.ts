import { all, assertBalanced, at, bal, fails, get, kit, ledger, post, run, sell, setup, tx, uuid, type Kit } from "./books-kit.ts";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { addPayment, createOrder } from "../src/server/orders.ts";
import { vatOf } from "../src/lib/money.ts";
import { putAccount } from "../src/server/books/chart.ts";
import * as C from "../src/server/books/close.ts";
import * as F from "../src/server/books/assets.ts";
import * as P from "../src/server/books/people.ts";
import * as T from "../src/server/books/tax.ts";

const NOW = at("2026-11-20");
const ready = async (from = "2026-10-01", balances: { code: string; amount: number }[] = [{ code: "1000", amount: 10_000_000 }], vat = 18, yearEnd?: number) => { const k = await kit(vat); setup(k, from, balances, NOW, yearEnd); return k; };
const undo = (k: Kit, id: string, now = NOW) => tx(() => ledger.reverse(k.biz, k.staff, id, { id: uuid(), reason: "wrong" }, now)).entry;
const lines = (e: { lines: { code: string; amount: number }[] }) => Object.fromEntries(e.lines.map((l) => [l.code, l.amount]));
const declare = (k: Kit, month: string, now = NOW, id = uuid()) => tx(() => T.declareVat(k.biz, k.staff, { id, month }, now));
const provide = (k: Kit, amount: number, date = "2026-11-20", now = NOW, id = uuid()) => tx(() => T.provideTax(k.biz, k.staff, T.incomeTaxBody.parse({ id, date, amount }), now));
const close = (k: Kit, month: string, now = NOW) => tx(() => C.closeMonth(k.biz, k.staff, { month }, now));
const reopen = (k: Kit, month: string, now = NOW) => tx(() => C.reopenMonth(k.biz, k.staff, { month }, now));
const check = (k: Kit, key: string, month = "2026-10", now = NOW) => { const c = C.checks(k.biz, month, now).find((x) => x.key === key)!; return [c.status, c.detail] as const; };
const is = (k: Kit, key: string, status: string, detail?: RegExp, month?: string, now?: number) => {
  const [s, d] = check(k, key, month, now);
  assert.equal(s, status, `${key}: ${d}`); if (detail) assert.match(d, detail);
};

describe("VAT", () => {
  it("shows a month, declares it, carries a credit forward, reverses and declares again", async () => {
    const k = await ready();
    const o = sell(k, "2026-10-10", 10), out = vatOf(o.total, 18);
    post(k, "2026-10-12", [["6140", 100_000], ["2145", 18_000], ["1000", -118_000]], NOW);
    const due = out - 18_000;
    let v = T.tax(k.biz, "2026-10", NOW).vat;
    assert.deepEqual(v, { rate: 18, salesNet: o.total - out, outputVat: out, inputVat: 18_000, due, toDeclare: due, declared: false, canDeclare: true, owed: 0 });
    assert.equal(T.tax(k.biz, undefined, NOW).month, "2026-11");
    fails("invalid", () => declare(k, "2026-11")); fails("invalid", () => declare(k, "2026-09")); fails("invalid", () => declare(k, "2026-12"));
    const id = uuid(), e = declare(k, "2026-10", NOW, id).entry;
    assert.equal(e.date, "2026-10-31"); assert.deepEqual(lines(e), { 2140: out, 2145: -18_000, 2147: -due });
    assert.equal(declare(k, "2026-10", NOW, id).created, false);
    fails("already_declared", () => declare(k, "2026-10"));
    v = T.tax(k.biz, "2026-10", NOW).vat;
    assert.deepEqual([v.outputVat, v.inputVat, v.due, v.toDeclare, v.declared, v.declaredEntryId, v.canDeclare, v.owed], [out, 18_000, due, 0, true, id, false, due]);
    assert.deepEqual({ ...get<object>("SELECT outputVat, inputVat FROM vat_returns WHERE businessId = ?", k.biz.id) }, { outputVat: out, inputVat: 18_000 });
    undo(k, id);
    v = T.tax(k.biz, "2026-10", NOW).vat;
    assert.deepEqual([v.outputVat, v.inputVat, v.declared, v.canDeclare, v.owed], [out, 18_000, false, true, 0]);   // neither the return nor its reversal is a movement
    declare(k, "2026-10");
    // November: more VAT paid than charged; a late October cost is carried with it
    post(k, "2026-11-03", [["6140", 1_000_000], ["2145", 180_000], ["1000", -1_180_000]], NOW);
    post(k, "2026-10-30", [["6140", 1_000], ["2145", 180], ["1000", -1_180]], NOW);
    const dec = at("2026-12-05"), w = T.tax(k.biz, "2026-11", dec).vat;
    assert.deepEqual([w.due, w.toDeclare], [-180_000, -180_180]);
    const n = declare(k, "2026-11", dec).entry;
    assert.deepEqual(lines(n), { 2145: -180_180, 2147: 180_180 });
    assert.equal(T.tax(k.biz, "2026-11", dec).vat.owed, due - 180_180);
    assert.deepEqual([bal(k, "2140"), bal(k, "2145")], [0, 0]);
    fails("not_reversible", () => undo(k, all<{ entryId: string }>("SELECT entryId FROM vat_returns WHERE businessId = ? AND month = '2026-10'", k.biz.id)[0].entryId, dec));
    assertBalanced(k);
  });
  it("declares in order, skips empty months, refuses closed and empty ones, counts opening VAT, keeps businesses apart", async () => {
    const k = await ready("2026-08-10", [{ code: "1000", amount: 10_000_000 }, { code: "2140", amount: 500 }]), o = await ready();
    post(k, "2026-09-03", [["1010", 118], ["4100", -100], ["2140", -18]], NOW); post(k, "2026-10-03", [["1010", 118], ["4100", -100], ["2140", -18]], NOW);
    assert.deepEqual([T.tax(k.biz, "2026-08", NOW).vat.outputVat, T.tax(k.biz, "2026-08", NOW).vat.toDeclare], [0, 500]);                          // the opening entry is dated inside August
    fails("earlier_month_due", () => declare(k, "2026-10")); assert.equal(T.tax(k.biz, "2026-10", NOW).vat.canDeclare, false);
    const id = uuid();
    fails("earlier_month_due", () => declare(k, "2026-09"));                                    // the opening balance stands in August
    assert.deepEqual(lines(declare(k, "2026-08").entry), { 2140: 500, 2147: -500 });
    assert.deepEqual(lines(declare(k, "2026-09", NOW, id).entry), { 2140: 18, 2147: -18 });
    assert.deepEqual(lines(declare(k, "2026-10").entry), { 2140: 18, 2147: -18 });
    fails("id_conflict", () => declare(o, "2026-10", NOW, id));
    fails("nothing_due", () => declare(o, "2026-10")); assert.equal(T.tax(o.biz, "2026-10", NOW).vat.canDeclare, false);
    post(o, "2026-10-03", [["1010", 118], ["4100", -100], ["2140", -18]], NOW);
    run("INSERT INTO closed_months (businessId, month, closedAt, closedBy) VALUES (?, '2026-10', 1, 'x')", o.biz.id);
    fails("month_closed", () => declare(o, "2026-10")); assert.equal(T.tax(o.biz, "2026-10", NOW).vat.canDeclare, false);
    post(o, "2026-11-03", [["1010", 118], ["4100", -100], ["2140", -18]], NOW);
    const dec = at("2026-12-05");
    assert.equal(T.tax(o.biz, "2026-11", dec).vat.canDeclare, true);                      // October is closed, so it does not stand in the way and is carried
    assert.deepEqual(lines(declare(o, "2026-11", dec).entry), { 2140: 36, 2147: -36 });
    const z = await ready("2026-09-01", [{ code: "2140", amount: 18 }]);                  // September's movement cancels the opening balance: nothing to declare, nothing blocked
    post(z, "2026-09-03", [["2140", 18], ["1010", -18]], NOW); post(z, "2026-10-03", [["1010", 18], ["2140", -18]], NOW);
    fails("nothing_due", () => declare(z, "2026-09")); is(z, "vat", "pass", undefined, "2026-09"); assert.equal(declare(z, "2026-10").created, true);
    assertBalanced(k); assertBalanced(o);
  });
  it("works for a business that charges no VAT; turnover is the last twelve months", async () => {
    const k = await ready("2025-10-01", [{ code: "1000", amount: 1 }], 0);
    const o = sell(k, "2026-10-10"); sell(k, "2025-10-31"); sell(k, "2025-11-01");
    const t = T.tax(k.biz, "2026-10", NOW);
    assert.deepEqual([t.vat.rate, t.vat.salesNet, t.vat.outputVat, t.vat.canDeclare], [0, o.total, 0, false]);
    assert.equal(t.turnover12m, 2 * o.total); assert.equal(t.vatThreshold, 200_000_000);
    fails("nothing_due", () => declare(k, "2026-10"));
  });
});

describe("income tax", () => {
  it("estimates on the year's profit, provides, pays and adjusts", async () => {
    const k = await ready("2026-05-15", [{ code: "1000", amount: 5_000_000 }, { code: "2150", amount: 70_000 }], 18, 6);
    post(k, "2026-06-30", [["1000", 900_000], ["4100", -900_000]], NOW);                  // last financial year
    post(k, "2026-07-02", [["1000", 1_000_005], ["4100", -1_000_005]], NOW); post(k, "2026-11-02", [["6100", 400_000], ["1000", -400_000]], NOW);
    let i = T.tax(k.biz, "2026-10", NOW).income;
    assert.deepEqual(i, { from: "2026-07-01", to: "2026-10-31", ratePercent: 30, profitBeforeTax: 1_000_005, estimate: 300_002, provided: 0, toProvide: 300_002, paid: 0, owed: 70_000 });   // 300,001.5 rounds up
    const id = uuid(), e = provide(k, 200_000, "2026-10-31", NOW, id).entry;
    assert.deepEqual([e.source, lines(e)], ["tax", { 7000: 200_000, 2150: -200_000 }]);
    assert.equal(provide(k, 200_000, "2026-10-31", NOW, id).created, false);
    provide(k, -5_000); post(k, "2026-11-04", [["2150", 120_000], ["1000", -120_000]], NOW);
    const wrong = post(k, "2026-11-04", [["2150", 1_000], ["1000", -1_000]], NOW); undo(k, wrong.id);
    i = T.tax(k.biz, "2026-11", NOW).income;
    assert.deepEqual([i.to, i.profitBeforeTax, i.estimate, i.provided, i.toProvide, i.paid, i.owed], ["2026-11-20", 600_005, 180_002, 195_000, -14_998, 120_000, 145_000]);
    i = T.tax(k.biz, "2026-06", NOW).income;                                              // opening tax is not a payment
    assert.deepEqual([i.from, i.to, i.estimate, i.paid], ["2025-07-01", "2026-06-30", 270_000, 0]);
    post(k, "2026-11-05", [["6100", 4_000_000], ["1000", -4_000_000]], NOW);
    assert.equal(T.tax(k.biz, "2026-11", NOW).income.estimate, 0);
    assert.equal(T.incomeTaxBody.safeParse({ id, date: "2026-11-01", amount: 0 }).success, false);
    fails("invalid", () => provide(k, 1, "2026-11-21")); const o = await ready(); fails("id_conflict", () => provide(o, 1, "2026-11-01", NOW, id));
    undo(k, id); assert.equal(bal(k, "7000"), -5_000); assertBalanced(k);
  });
});

describe("month-end checks", () => {
  it("passes every check on a tidy, empty month", async () => {
    const k = await ready();
    const c = C.checks(k.biz, "2026-10", NOW);
    assert.deepEqual(c.map((x) => x.key), ["ended", "order", "balanced", "sales", "stock", "depreciation", "payroll", "vat", "negative", "counted", "capital", "suppliers", "assets", "wages", "open_orders"]);
    assert.deepEqual(c.filter((x) => x.status !== "pass"), []);
    assert.ok(c.every((x) => x.name && x.detail));
  });
  it("ended and order", async () => {
    const k = await ready();
    is(k, "ended", "fail", /2026-11-30/, "2026-11"); is(k, "ended", "fail", undefined, "2026-10", at("2026-10-31", 23)); is(k, "ended", "pass", undefined, "2026-10", at("2026-11-01", 0));
    is(k, "order", "fail", /Close 2026-10 first/, "2026-11"); close(k, "2026-10"); is(k, "order", "pass", undefined, "2026-11");
  });
  it("balanced", async () => {
    const k = await ready(), e = post(k, "2026-10-03", [["1010", 5_000], ["4100", -5_000]], NOW);
    run("UPDATE entry_lines SET amount = 17500 WHERE entryId = ? AND code = '1010'", e.id);
    is(k, "balanced", "fail", /Out by TZS 12,500\. Look at J-000001\./);
    run("DELETE FROM entry_lines WHERE entryId = ?", e.id); is(k, "balanced", "fail", /J-000001/);
    fails("checks_failed", () => close(k, "2026-10"));
  });
  it("sales: totals, discounts and part-payments, from mid-month books", async () => {
    const k = await kit(); sell(k, "2026-10-05");
    const p = k.products[0], id = uuid();
    tx(() => createOrder(k.biz, k.staff, { id, type: "counter", items: [{ id: uuid(), productId: p.id, qty: 1 }] } as never, at("2026-10-14")));
    tx(() => addPayment(k.biz, k.staff, id, { id: uuid(), method: "cash", amount: 300 } as never, at("2026-10-14")));
    setup(k, "2026-10-15", [], NOW);
    const o = sell(k, "2026-10-20", 3);
    is(k, "sales", "pass", new RegExp(`TZS ${o.total.toLocaleString("en-US")} sold`)); is(k, "open_orders", "pass");
    assert.equal(bal(k, "2050"), -300);
    tx(() => addPayment(k.biz, k.staff, id, { id: uuid(), method: "cash", amount: p.price - 300 } as never, at("2026-11-02")));   // closes next month
    is(k, "sales", "pass"); is(k, "sales", "pass", undefined, "2026-11"); assert.equal(bal(k, "2050"), 0);
    const j = post(k, "2026-10-25", [["1010", 900], ["2050", -900]], NOW);
    is(k, "sales", "fail", /Part-payments held are TZS 300; the books have TZS 1,200/); undo(k, j.id); is(k, "sales", "pass");
    run("DELETE FROM entries WHERE businessId = ? AND source = 'sales' AND date = '2026-10-20'", k.biz.id);
    is(k, "sales", "fail", /the books have TZS 0/);
    fails("checks_failed", () => close(k, "2026-10"));
    tx(() => ledger.syncSalesDay(k.biz.id, "2026-10-20", NOW));
    is(k, "sales", "pass"); declare(k, "2026-10"); assert.equal(close(k, "2026-10").closed, true); assertBalanced(k);
  });
  it("stock, depreciation and payroll", async () => {
    const k = await ready();
    run("INSERT INTO stock_items (id, businessId, name, unit) VALUES (?, ?, 'Rice', 'kg')", uuid(), k.biz.id);
    is(k, "stock", "fail", /Count the stock/);
    const count = (date: string) => run("INSERT INTO stock_counts (id, businessId, date, value, staffId, createdAt) VALUES (?, ?, ?, 0, 'x', 1)", uuid(), k.biz.id, date);
    count("2026-11-01"); is(k, "stock", "fail"); count("2026-10-31"); is(k, "stock", "pass");
    run("UPDATE stock_items SET active = 0 WHERE businessId = ?", k.biz.id); is(k, "stock", "pass", /No stock items/, "2026-11");

    tx(() => F.addAsset(k.biz, k.staff, F.assetBody.parse({ id: uuid(), name: "Oven", code: "1520", cost: 120_000, boughtOn: "2026-10-10", months: 12, account: "1000" }), NOW));
    is(k, "depreciation", "fail", /TZS 10,000 is still to be charged on 1 asset/);
    tx(() => F.chargeDepreciation(k.biz, k.staff, { id: uuid(), month: "2026-10" }, NOW)); is(k, "depreciation", "pass");

    tx(() => P.putEmployee(k.biz, uuid(), P.employeeBody.parse({ name: "Asha", salary: 100_000, paye: true, nssf: true, startedOn: "2026-10-01" })));
    tx(() => P.putEmployee(k.biz, uuid(), P.employeeBody.parse({ name: "Unpaid", salary: 0, paye: true, nssf: true, startedOn: "2026-10-01" })));
    is(k, "payroll", "warn", /1 person not yet paid, TZS 100,000/);
    tx(() => P.runPayroll(k.biz, k.staff, P.payrollBody.parse({ id: uuid(), month: "2026-10", account: "1000" }), NOW));
    is(k, "payroll", "pass"); is(k, "wages", "pass", /in the books/);
  });
  it("vat, negative, counted, capital", async () => {
    const k = await ready();
    post(k, "2026-10-03", [["1010", 118], ["4100", -100], ["2140", -18]], NOW);
    is(k, "vat", "fail", /TZS 18 on sales/); is(k, "vat", "fail", undefined, "2026-11"); assert.throws(() => close(k, "2026-10"), /Fix these first: VAT declared$/); is(k, "counted", "warn", /TZS 118 of cash/); is(k, "counted", "warn", undefined, "2026-11");   // still held next month
    declare(k, "2026-10"); is(k, "vat", "pass");
    const n = (date: string, account = "1010") => run("INSERT INTO money_counts (id, businessId, account, date, expected, counted, staffId, createdAt) VALUES (?, ?, ?, ?, 0, 0, 'x', 1)", uuid(), k.biz.id, account, date);
    n("2026-10-05", "1020"); n("2026-11-05"); is(k, "counted", "warn"); n("2026-10-05"); is(k, "counted", "pass");
    is(k, "negative", "pass"); post(k, "2026-10-04", [["6100", 12_618], ["1010", -12_618]], NOW); post(k, "2026-11-01", [["1010", 20_000], ["4100", -20_000]], NOW);
    is(k, "negative", "warn", /Cash on hand TZS -12,500/); is(k, "negative", "pass", undefined, "2026-11");
    post(k, "2026-10-06", [["6100", 1_500_000], ["1000", -1_500_000]], NOW); post(k, "2026-10-06", [["6140", 999_999], ["1000", -999_999]], NOW); is(k, "capital", "pass");
    const big = post(k, "2026-10-06", [["6140", 1_000_000], ["1000", -1_000_000]], NOW);
    is(k, "capital", "warn", new RegExp(`${big.ref} Repairs and maintenance TZS 1,000,000`));
    undo(k, big.id); is(k, "capital", "pass");
    for (let i = 0; i < 6; i++) post(k, "2026-10-07", [["6190", 1_000_000 + i], ["1000", -1_000_000 - i]], NOW);
    assert.equal(check(k, "capital")[1].split(";").length, 5); assert.match(check(k, "capital")[1], /1,000,005/);
    assertBalanced(k);
  });
  it("suppliers, assets, wages, open orders", async () => {
    const k = await ready();
    const s = uuid(), bill = uuid(), e = post(k, "2026-10-05", [["6140", 50_000], ["2000", -50_000]], NOW);
    is(k, "suppliers", "warn", /Unpaid bills come to TZS 0; the books have TZS 50,000/);
    run("INSERT INTO suppliers (id, businessId, name) VALUES (?, ?, 'S')", s, k.biz.id);
    run("INSERT INTO bills (id, businessId, supplierId, number, date, amount, code, entryId, createdAt) VALUES (?, ?, ?, '1', '2026-10-05', 50000, '6140', ?, 1)", bill, k.biz.id, s, e.id);
    is(k, "suppliers", "pass");
    const p = post(k, "2026-11-02", [["2000", 20_000], ["1000", -20_000]], NOW);
    run("INSERT INTO bill_payments (id, businessId, billId, date, account, amount, entryId) VALUES (?, ?, ?, '2026-11-02', '1000', 20000, ?)", uuid(), k.biz.id, bill, p.id);
    is(k, "suppliers", "pass"); is(k, "suppliers", "pass", /TZS 30,000 owed/, "2026-11");

    post(k, "2026-10-05", [["1520", 5_000], ["1000", -5_000]], NOW); is(k, "assets", "warn", /TZS 0 at cost less TZS 0; the books have TZS 5,000 less TZS 0/);
    tx(() => F.addAsset(k.biz, k.staff, F.assetBody.parse({ id: uuid(), name: "Pan", code: "1520", cost: 5_000, boughtOn: "2026-10-05", months: 5, account: null }), NOW)); is(k, "assets", "pass");

    post(k, "2026-10-31", [["6000", 100_000], ["1000", -100_000]], NOW); is(k, "wages", "warn", /Wages of TZS 100,000/);
    tx(() => ledger.patchSettings(k.biz, { payroll: { paye: true, nssf: false, wcf: false, sdl: true } })); is(k, "wages", "pass", /No employer charges/);   // PAYE is the employee's; SDL needs ten
    tx(() => ledger.patchSettings(k.biz, { payroll: { paye: false, nssf: false, wcf: true, sdl: false } })); is(k, "wages", "warn");
    post(k, "2026-10-31", [["6022", 500], ["2120", -500]], NOW); is(k, "wages", "pass");

    const id = uuid();
    tx(() => createOrder(k.biz, k.staff, { id, type: "counter", items: [{ id: uuid(), productId: k.products[0].id, qty: 1 }] } as never, at("2026-10-31", 23)));
    is(k, "open_orders", "warn", /1 order from/); is(k, "open_orders", "pass", undefined, "2026-11");
    sell(k, "2026-10-31"); run("UPDATE orders SET status = 'void' WHERE id = ?", id); is(k, "open_orders", "pass"); assertBalanced(k);
  });
});

describe("closing and reopening", () => {
  it("closes in order, blocks posting, shows who, and reopens only the latest", async () => {
    const k = await ready("2026-08-20"), dec = at("2026-12-02");
    const v = C.closeView(k.biz, undefined, NOW);
    assert.deepEqual([v.month, v.closed, v.months.map((m) => m.month)], ["2026-08", false, ["2026-11", "2026-10", "2026-09", "2026-08"]]);
    fails("invalid", () => C.closeView(k.biz, "2026-07", NOW)); fails("invalid", () => C.closeView(k.biz, "2026-12", NOW));
    fails("checks_failed", () => close(k, "2026-09")); fails("checks_failed", () => close(k, "2026-11")); fails("invalid", () => close(k, "2026-07"));
    assert.throws(() => close(k, "2026-11"), /The month has ended, Earlier months are closed/);
    fails("not_latest", () => reopen(k, "2026-08"));
    const c = close(k, "2026-08");
    assert.deepEqual(c.months.at(-1), { month: "2026-08", closed: true, closedAt: NOW, closedBy: "Boss" }); assert.equal(c.closed, true);
    fails("already_closed", () => close(k, "2026-08"));
    assert.equal(C.closeView(k.biz, undefined, NOW).month, "2026-09");
    fails("month_closed", () => post(k, "2026-08-25", [["1010", 1], ["4100", -1]], NOW)); fails("month_closed", () => provide(k, 1, "2026-08-25"));
    post(k, "2026-09-01", [["1010", 1], ["4100", -1]], NOW);
    close(k, "2026-09"); close(k, "2026-10");
    fails("not_latest", () => reopen(k, "2026-09"));
    assert.equal(reopen(k, "2026-10").closed, false);
    fails("not_latest", () => reopen(k, "2026-10"));
    post(k, "2026-10-25", [["1010", 1], ["4100", -1]], NOW);
    assert.equal(close(k, "2026-10", dec).closed, true); assert.equal(close(k, "2026-11", dec).closed, true);
    assert.deepEqual(all("SELECT month, closedBy, reopenedAt, reopenedBy FROM closed_months WHERE businessId = ? AND month = '2026-10' ORDER BY id", k.biz.id).map((r) => ({ ...r })), [
      { month: "2026-10", closedBy: k.staff.id, reopenedAt: NOW, reopenedBy: k.staff.id }, { month: "2026-10", closedBy: k.staff.id, reopenedAt: null, reopenedBy: null }]);
    assertBalanced(k);
  });
  it("a warning does not stop a close; businesses are separate; not set up is refused", async () => {
    const k = await ready(), o = await ready(), unset = await kit();
    post(k, "2026-10-03", [["6100", 5], ["1010", -5]], NOW);
    is(k, "negative", "warn"); close(k, "2026-10");
    assert.equal(C.closeView(o.biz, undefined, NOW).closed, false); fails("not_latest", () => reopen(o, "2026-10"));
    post(o, "2026-10-03", [["1010", 1], ["4100", -1]], NOW);
    for (const fn of [() => close(unset, "2026-10"), () => reopen(unset, "2026-10"), () => C.closeView(unset.biz, undefined, NOW), () => T.tax(unset.biz, undefined, NOW), () => F.assets(unset.biz, undefined, NOW), () => P.payroll(unset.biz, undefined, NOW), () => declare(unset, "2026-10")]) fails("books_not_set_up", fn);
    assert.equal(tx(() => putAccount(k.biz, "1050", { name: "Second bank", line: "CASH" })).created, true);
  });
});
