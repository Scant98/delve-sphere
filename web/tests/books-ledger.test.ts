import { all, assertBalanced, at, bal, fails, get, kit, ledger, post, run, sell, setup, tx, uuid } from "./books-kit.ts";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { vatOf } from "../src/lib/money.ts";
import { payeOn, payslip } from "../src/lib/payroll.ts";
import { createOrder, addPayment } from "../src/server/orders.ts";
import { summary } from "../src/server/reports.ts";
import { putAccount } from "../src/server/books/chart.ts";
import { deleteMethod, putMethod } from "../src/server/catalog.ts";

const NOW = at("2026-11-20");
describe("posting rules", () => {
  it("refuses unbalanced, one-line, unknown, future, pre-start, closed-month and not-set-up postings", async () => {
    const k = await kit();
    fails("books_not_set_up", () => post(k, "2026-11-01", [["1010", 1], ["4100", -1]], NOW));
    setup(k, "2026-10-01", [], NOW);
    fails("invalid", () => post(k, "2026-11-01", [["1010", 100], ["4100", -99]], NOW));
    fails("invalid", () => post(k, "2026-11-01", [["1010", 100]], NOW));
    fails("invalid", () => post(k, "2026-11-01", [["1010", 100], ["9999", -100]], NOW));
    fails("invalid", () => post(k, "2026-11-21", [["1010", 100], ["4100", -100]], NOW));
    fails("invalid", () => post(k, "2026-09-30", [["1010", 100], ["4100", -100]], NOW));
    run("INSERT INTO closed_months (businessId, month, closedAt, closedBy) VALUES (?, '2026-10', 1, 'x')", k.biz.id);
    fails("month_closed", () => post(k, "2026-10-31", [["1010", 100], ["4100", -100]], NOW));
    const e = post(k, "2026-11-01", [["1010", 100], ["4100", -100]], NOW);
    assert.equal(e.ref, "J-000001"); assert.equal(bal(k, "1010"), 100);
    assert.deepEqual(all("SELECT * FROM events WHERE businessId = ? AND entity NOT IN ('order','product','category','table','staff','business')", k.biz.id), []);
  });
  it("is idempotent by id and never leaks another business's entry", async () => {
    const k = await kit(), o = await kit();
    setup(k, "2026-10-01", [], NOW); setup(o, "2026-10-01", [], NOW);
    const b = { id: uuid(), date: "2026-11-01", memo: "m", lines: [{ code: "1010", amount: 5, note: undefined }, { code: "4100", amount: -5, note: undefined }] };
    assert.equal(tx(() => ledger.postManual(k.biz, k.staff, b, NOW)).created, true);
    assert.equal(tx(() => ledger.postManual(k.biz, k.staff, b, NOW)).created, false);
    fails("id_conflict", () => tx(() => ledger.postManual(o.biz, o.staff, b, NOW)));
    fails("not_found", () => ledger.entry(o.biz, b.id));
    assert.equal(bal(k, "1010"), 5); assert.equal(bal(o, "1010"), 0);
  });
  it("reverses once, dated the original while open and today when closed", async () => {
    const k = await kit(); setup(k, "2026-10-01", [], NOW);
    const e = post(k, "2026-10-05", [["1010", 100], ["4100", -100]], NOW), f = post(k, "2026-10-06", [["1010", 40], ["4100", -40]], NOW);
    const r = tx(() => ledger.reverse(k.biz, k.staff, e.id, { id: uuid(), reason: "typo" }, NOW)).entry;
    assert.equal(r.date, "2026-10-05"); assert.equal(bal(k, "1010"), 40);
    fails("not_reversible", () => tx(() => ledger.reverse(k.biz, k.staff, e.id, { id: uuid(), reason: "x" }, NOW)));
    fails("not_reversible", () => tx(() => ledger.reverse(k.biz, k.staff, r.id, { id: uuid(), reason: "x" }, NOW)));
    run("INSERT INTO closed_months (businessId, month, closedAt, closedBy) VALUES (?, '2026-10', 1, 'x')", k.biz.id);
    assert.equal(tx(() => ledger.reverse(k.biz, k.staff, f.id, { id: uuid(), reason: "x" }, NOW)).entry.date, "2026-11-20");
    assert.equal(bal(k, "1010", "2026-10-31"), 40); assert.equal(bal(k, "1010"), 0);
    assertBalanced(k);
  });
});

describe("sales post themselves", () => {
  it("equals the reports: per-order VAT, discounts, methods, change off cash", async () => {
    const k = await kit(); setup(k, "2026-11-01", [], at("2026-11-01"));
    const p = { ...k.products[0] };
    run("UPDATE products SET price = 5500 WHERE id = ?", p.id);
    sell(k, "2026-11-10", 1, [{ method: "cash", amount: 10_000 }], p);                                  // change 4,500
    sell(k, "2026-11-10", 1, [{ method: "mpesa", amount: 2_500 }, { method: "card", amount: 3_000 }], p);
    const id = uuid();
    tx(() => createOrder(k.biz, k.staff, { id, type: "counter", items: [{ id: uuid(), productId: p.id, qty: 2 }] } as never, at("2026-11-10")));
    run("UPDATE orders SET discount = 1000, total = total - 1000 WHERE id = ?", id);
    tx(() => addPayment(k.biz, k.staff, id, { id: uuid(), method: "cash", amount: 10_000 } as never, at("2026-11-10")));
    const s = summary(k.biz, new URLSearchParams("from=2026-11-10&to=2026-11-10"));
    assert.equal(s.gross, 5500 + 5500 + 10_000);
    assert.equal(-bal(k, "2140"), s.vat); assert.equal(s.vat, 2 * vatOf(5500, 18) + vatOf(10_000, 18));
    assert.equal(-(bal(k, "4000") + bal(k, "4080")), s.net);
    assert.equal(bal(k, "4080"), 1000 - vatOf(1000, 18));
    assert.equal(bal(k, "1010"), s.byMethod.cash); assert.equal(bal(k, "1031"), 2500); assert.equal(bal(k, "1040"), 3000); assert.equal(bal(k, "2050"), 0);
    assert.equal(all("SELECT id FROM entries WHERE businessId = ? AND source = 'sales'", k.biz.id).length, 1);
    assertBalanced(k);
    const e = get<{ id: string }>("SELECT id FROM entries WHERE businessId = ? AND source = 'sales'", k.biz.id)!;
    fails("not_reversible", () => tx(() => ledger.reverse(k.biz, k.staff, e.id, { id: uuid(), reason: "x" }, NOW)));
  });
  it("a payment method the business added has its own account, which follows its name until the books rename it", async () => {
    const k = await kit(), early = uuid(), late = uuid(), codeOf = (m: string) => get<{ code: string; name: string }>("SELECT code, name FROM accounts WHERE businessId = ? AND method = ?", k.biz.id, m);
    tx(() => putMethod(k.biz, early, { name: "CRDB Lipa" }));
    sell(k, "2026-11-10", 1, [{ method: early, amount: k.products[0].price }]);              // sold before the books start here
    assert.equal(codeOf(early), undefined);
    assert.deepEqual(ledger.info(k.biz).accounts.filter((a) => a.code === "1035").map((a) => a.name), ["CRDB Lipa"]);   // offered before the books start
    setup(k, "2026-11-01", [], at("2026-11-12"));
    assert.deepEqual({ ...codeOf(early) }, { code: "1035", name: "CRDB Lipa" }); assert.equal(bal(k, "1035"), k.products[0].price);
    tx(() => putMethod(k.biz, late, { name: "Selcom" }));                                      // books running: the account is ready at once
    assert.equal(codeOf(late)!.code, "1036");
    tx(() => putMethod(k.biz, late, { name: "Selcom Pay" })); assert.equal(codeOf(late)!.name, "Selcom Pay");
    run("UPDATE accounts SET name = 'Selcom float' WHERE businessId = ? AND code = '1036'", k.biz.id);
    tx(() => putMethod(k.biz, late, { name: "Selcom" })); assert.equal(codeOf(late)!.name, "Selcom float");
    tx(() => deleteMethod(k.biz, early));                                                      // removed: the day still posts to the same account
    tx(() => ledger.syncSalesDay(k.biz.id, "2026-11-10")); assert.equal(bal(k, "1035"), k.products[0].price);
    assertBalanced(k);
  });
  it("money already in an added wallet is entered when the books start, on the code shown, also after another was removed", async () => {
    const k = await kit(), gone = uuid(), kept = uuid();
    tx(() => putMethod(k.biz, gone, { name: "Old wallet" })); tx(() => putMethod(k.biz, kept, { name: "Selcom" }));
    const shown = ledger.info(k.biz).accounts.find((a) => a.name === "Selcom")!.code;
    tx(() => deleteMethod(k.biz, gone));
    assert.equal(ledger.info(k.biz).accounts.some((a) => a.name === "Old wallet"), false);
    setup(k, "2026-11-01", [{ code: shown, amount: 70_000 }], at("2026-11-12"));
    assert.equal(bal(k, shown), 70_000); assert.equal(get<{ m: string }>("SELECT method m FROM accounts WHERE businessId = ? AND code = ?", k.biz.id, shown)!.m, kept);
    assertBalanced(k);
  });
  it("the report splits each day's money by method, and every day adds up to its sales", async () => {
    const k = await kit(), lipa = uuid(), p = k.products[0].price; tx(() => putMethod(k.biz, lipa, { name: "CRDB Lipa" }));
    sell(k, "2026-11-10", 1, [{ method: lipa, amount: p }]); sell(k, "2026-11-10", 2, [{ method: "card", amount: p }, { method: "cash", amount: p + 500 }]);   // 500 change
    sell(k, "2026-11-12", 1, [{ method: "cash", amount: p }]);
    const s = summary(k.biz, new URLSearchParams({ from: "2026-11-09", to: "2026-11-12" }));
    assert.deepEqual(s.byDay.map((d) => [d.date, d.byMethod]), [["2026-11-10", { cash: p, [lipa]: p, card: p }], ["2026-11-12", { cash: p }]]);
    for (const d of s.byDay) assert.equal(Object.values(d.byMethod).reduce((x, y) => x + y, 0), d.gross);
    assert.deepEqual(s.byMethod, { cash: 2 * p, [lipa]: p, card: p }); assert.deepEqual(s.payments, { cash: 2, [lipa]: 1, card: 1 }); assert.equal(s.gross, 4 * p);
  });
  it("part-payment across midnight sits in 2050 until the order closes", async () => {
    const k = await kit(); setup(k, "2026-11-01", [], at("2026-11-01"));
    const id = uuid(), p = k.products[0];
    tx(() => createOrder(k.biz, k.staff, { id, type: "counter", items: [{ id: uuid(), productId: p.id, qty: 1 }] } as never, at("2026-11-10", 22)));
    tx(() => addPayment(k.biz, k.staff, id, { id: uuid(), method: "cash", amount: 500 } as never, at("2026-11-10", 22)));
    assert.equal(bal(k, "2050"), -500); assert.equal(bal(k, "1010"), 500); assert.equal(bal(k, "4000"), 0);
    tx(() => addPayment(k.biz, k.staff, id, { id: uuid(), method: "cash", amount: p.price - 500 } as never, at("2026-11-11", 1)));
    assert.equal(bal(k, "2050"), 0); assert.equal(bal(k, "1010"), p.price); assert.equal(-bal(k, "4000") - bal(k, "2140"), p.price);
    assert.equal(bal(k, "4000", "2026-11-10"), 0); assertBalanced(k);
  });
  it("set-up back-fills past days, and repeating it with a later start drops earlier ones; straddling part-payments stay balanced", async () => {
    const k = await kit(0);
    const p = k.products[0];
    sell(k, "2026-10-30", 1, undefined, p); sell(k, "2026-11-02", 2, undefined, p); sell(k, "2026-11-02", 1, undefined, p, 23);
    const id = uuid();
    tx(() => createOrder(k.biz, k.staff, { id, type: "counter", items: [{ id: uuid(), productId: p.id, qty: 1 }] } as never, at("2026-10-31", 23)));
    tx(() => addPayment(k.biz, k.staff, id, { id: uuid(), method: "cash", amount: 300 } as never, at("2026-10-31", 23)));
    tx(() => addPayment(k.biz, k.staff, id, { id: uuid(), method: "cash", amount: p.price - 300 } as never, at("2026-11-01", 1)));
    const a = setup(k, "2026-10-01", [{ code: "1000", amount: 1_000_000 }, { code: "1505", amount: 200 }, { code: "2000", amount: 300_000 }], NOW);
    assert.equal(a.suggestedFrom, "2026-10-01"); assert.equal(-bal(k, "4000"), 5 * p.price);
    assert.equal(bal(k, "1505"), -200); assert.equal(bal(k, "3100"), -(1_000_000 - 200 - 300_000)); assert.equal(bal(k, "2050"), 0);
    assert.deepEqual(a.opening.map((o) => [o.code, o.amount]).sort(), [["1000", 1_000_000], ["1505", 200], ["2000", 300_000]]);
    const b = setup(k, "2026-11-01", [{ code: "1010", amount: 5_000 }], NOW);
    assert.equal(b.from, "2026-11-01"); assert.equal(-bal(k, "4000"), 4 * p.price); assert.equal(bal(k, "2050"), 0);
    assert.equal(bal(k, "1010"), 5_000 + 4 * p.price - 300); assert.equal(bal(k, "1000"), 0);
    fails("invalid", () => setup(k, "2026-11-01", [{ code: "4000", amount: 5 }], NOW));
    post(k, "2026-11-05", [["1010", 1], ["4100", -1]], NOW);
    fails("has_entries", () => setup(k, "2026-11-10", [], NOW));
    assertBalanced(k);
  });
  it("posts nothing before the books are set up, and deleting a business cascades", async () => {
    const k = await kit(); sell(k, "2026-11-10");
    assert.equal(all("SELECT id FROM entries WHERE businessId = ?", k.biz.id).length, 0);
    setup(k, "2026-11-01", [{ code: "1000", amount: 5 }], NOW);
    run("DELETE FROM events WHERE businessId = ?", k.biz.id);
    run("DELETE FROM businesses WHERE id = ?", k.biz.id);
    assert.equal(all("SELECT 1 FROM entry_lines WHERE businessId = ?", k.biz.id).length, 0);
  });
});

describe("chart, dates and payroll maths", () => {
  it("guards the chart", async () => {
    const k = await kit(); setup(k, "2026-11-01", [], NOW);
    assert.equal(tx(() => putAccount(k.biz, "6165", { name: "Decor", line: "ADMIN_EXPENSES" })).created, true);
    fails("invalid", () => tx(() => putAccount(k.biz, "1600", { name: "X", line: "ADMIN_EXPENSES" })));
    fails("system_account", () => tx(() => putAccount(k.biz, "1010", { name: "Till", active: false })));
    assert.equal(tx(() => putAccount(k.biz, "1010", { name: "Till" })).view.name, "Till");
    post(k, "2026-11-02", [["6165", 10], ["1010", -10]], NOW);
    fails("account_in_use", () => tx(() => putAccount(k.biz, "6165", { name: "Decor", line: "STAFF_COSTS" })));
  });
  it("month and year helpers", () => {
    assert.equal(ledger.monthEnd("2028-02"), "2028-02-29"); assert.equal(ledger.addMonths("2026-12", 1), "2027-01"); assert.equal(ledger.addMonths("2026-01", -1), "2025-12");
    assert.equal(ledger.yearStart("2026-11-20", 12), "2026-01-01"); assert.equal(ledger.yearStart("2026-06-30", 6), "2025-07-01"); assert.equal(ledger.yearStart("2026-07-01", 6), "2026-07-01");
    assert.equal(ledger.date.safeParse("2026-02-30").success, false);
  });
  it("PAYE bands and payslips", () => {
    for (const [t, v] of [[0, 0], [270_000, 0], [270_001, 0], [520_000, 20_000], [760_000, 68_000], [1_000_000, 128_000], [1_500_000, 278_000]] as const) assert.equal(payeOn(t), v, String(t));
    const p = payslip({ salary: 800_000, unpaidDays: 3, daysInMonth: 30, bonus: 100_000, advance: 50_000, paye: true, nssf: true, wcf: true, sdl: true });
    assert.deepEqual([p.cut, p.gross, p.nssfEmployee, p.taxable, p.paye, p.net, p.nssfEmployer, p.wcf, p.sdl], [80_000, 820_000, 82_000, 738_000, 63_600, 624_400, 82_000, 4_100, 28_700]);
  });
});
