// One regression per defect the independent audit demonstrated.
import { all, assertBalanced, at, bal, fails, get, kit, ledger, post, run, sell, setup, tx, uuid, type Kit } from "./books-kit.ts";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as C from "../src/server/books/close.ts";
import * as F from "../src/server/books/assets.ts";
import * as K from "../src/server/books/stock.ts";
import * as M from "../src/server/books/money.ts";
import * as P from "../src/server/books/people.ts";
import * as S from "../src/server/books/suppliers.ts";
import * as T from "../src/server/books/tax.ts";
import { putAccount } from "../src/server/books/chart.ts";
import { statements } from "../src/server/books/statements.ts";

const NOW = at("2026-03-20");
const ready = async (opening: { code: string; amount: number }[] = []) => { const k = await kit(18); setup(k, "2026-01-01", [{ code: "1000", amount: 50_000_000 }, ...opening], NOW); return k; };
const item = (k: Kit, over: object = {}, id: string = uuid(), now = NOW) => tx(() => K.putItem(k.biz, k.staff, id, K.itemBody.parse({ name: `I${id.slice(0, 4)}`, unit: "kg", ...over }), now)).view;
const move = (k: Kit, itemId: string, qty: number, date: string, cost?: number, kind = "receive") => tx(() => K.postMove(k.biz, k.staff, K.moveBody.parse({ id: uuid(), itemId, date, kind, qty, cost }), NOW)).move;
const shelf = (k: Kit, itemId: string, qty: number, date: string, id: string = uuid()) => tx(() => K.postCount(k.biz, k.staff, K.countBody.parse({ id, date, items: [{ itemId, qty }] }), NOW)).count;
const of = (k: Kit, id: string) => K.stockView(k.biz, new URLSearchParams(), NOW).items.find((i) => i.id === id)!;
const undo = (k: Kit, id: string, rid: string = uuid()) => tx(() => ledger.reverse(k.biz, k.staff, id, { id: rid, reason: "x" }, NOW));
const declare = (k: Kit, m: string) => tx(() => T.declareVat(k.biz, k.staff, { id: uuid(), month: m }, NOW)).entry;
const vatSale = (k: Kit, d: string) => post(k, d, [["1010", 118], ["4100", -100], ["2140", -18]], NOW);
const close = (k: Kit, m: string) => run("INSERT INTO closed_months (businessId, month, closedAt, closedBy) VALUES (?, ?, 1, 'x')", k.biz.id, m);
const bill = (k: Kit, over: object) => {
  const sid = uuid(); tx(() => S.putSupplier(k.biz, sid, { name: "S" } as never));
  return tx(() => S.postBill(k.biz, k.staff, S.billBody.parse({ id: uuid(), supplierId: sid, number: "1", date: "2026-01-10", amount: 1000, code: "5000", ...over }), NOW)).bill;
};

describe("VAT is declared once", () => {
  it("an opening balance has to go first, and a month a later return took in is settled", async () => {
    const k = await ready([{ code: "2140", amount: 180_000 }]); vatSale(k, "2026-02-03");
    fails("earlier_month_due", () => declare(k, "2026-02")); declare(k, "2026-01"); declare(k, "2026-02");
    assert.equal(-bal(k, "2147"), 180_018); assert.equal(bal(k, "2140"), 0);
    const z = await ready(); vatSale(z, "2026-02-03"); declare(z, "2026-02"); vatSale(z, "2026-01-05");   // late, into a month that needed no return
    fails("already_declared", () => declare(z, "2026-01"));
    assert.equal(C.checks(z.biz, "2026-01", NOW).find((c) => c.key === "vat")!.status, "pass"); assert.equal(T.tax(z.biz, "2026-01", NOW).vat.canDeclare, false);
    assert.equal(-bal(z, "2147"), 18); assert.equal(-bal(z, "2140"), 18);                                  // waits for March's return
  });
});

describe("a stock count settles what came before it", () => {
  it("is valued at the cost of its own day", async () => {
    const k = await ready(), i = item(k);
    move(k, i.id, 100_000, "2026-01-10", 1_000); move(k, i.id, 100_000, "2026-02-03", 3_000);
    assert.equal(shelf(k, i.id, 100_000, "2026-01-31").value, 100_000); assert.equal(bal(k, "1100", "2026-01-31"), 100_000);
  });
  it("refuses goods dated before it, keeps its quantities when a purchase is reversed, and hides the past rather than restating it", async () => {
    const k = await ready(), i = item(k);
    const b = bill(k, { stock: [{ itemId: i.id, qty: 10_000, amount: 1_000 }] });
    shelf(k, i.id, 10_000, "2026-01-31");
    fails("counted", () => move(k, i.id, 1_000, "2026-01-20", undefined, "waste")); fails("counted", () => move(k, i.id, 1_000, "2026-01-20"));
    fails("counted", () => bill(k, { stock: [{ itemId: i.id, qty: 1, amount: 1 }] }));
    undo(k, b.entryId!); assert.equal(of(k, i.id).onHand, 10_000); assert.equal(bal(k, "5000"), 0); assert.equal(bal(k, "1100"), 1_000);
    fails("counted", () => tx(() => K.deleteMove(k.biz, get<{ id: string }>("SELECT id FROM stock_moves WHERE itemId = ? AND kind = 'receive'", i.id)!.id)));
    fails("invalid", () => K.stockView(k.biz, new URLSearchParams("asOf=2026-01-15"), NOW)); assertBalanced(k);
  });
  it("gives back the average when receipts are undone out of order", async () => {
    const k = await ready(), i = item(k);
    move(k, i.id, 10_000, "2026-01-05", 100);
    const a = move(k, i.id, 10_000, "2026-01-06", 100_000), b = move(k, i.id, 10_000, "2026-01-07", 100);
    tx(() => K.deleteMove(k.biz, a.id)); assert.ok(Math.abs(of(k, i.id).cost - 100) <= 1, String(of(k, i.id).cost));
    tx(() => K.deleteMove(k.biz, b.id)); assert.ok(Math.abs(of(k, i.id).cost - 100) <= 2, String(of(k, i.id).cost));
  });
  it("a count that changed nothing can be taken off, and a re-link never blocks one", async () => {
    const k = await ready(), [p] = k.products, i = item(k, { productId: p.id }, uuid(), at("2026-01-01", 1));
    move(k, i.id, 10_000, "2026-01-05", 0); sell(k, "2026-01-08", 2, undefined, p);
    const c = shelf(k, i.id, 8_000, "2026-02-03"); assert.equal(c.entryId, undefined);
    fails("invalid", () => shelf(k, i.id, 8_000, "2026-01-31")); tx(() => K.deleteCount(k.biz, c.id));
    item(k, { name: "X", productId: null }, i.id, at("2026-02-03"));
    assert.equal(shelf(k, i.id, 7_000, "2026-01-31").lines[0].expected, 8_000); assert.equal(of(k, i.id).onHand, 7_000);
  });
});

describe("nothing rewrites or repeats what was recorded", () => {
  it("the financial year is fixed once a month is closed", async () => {
    const k = await ready(); tx(() => ledger.patchSettings(k.biz, { yearEndMonth: 6 })); close(k, "2026-01");
    fails("month_closed", () => tx(() => ledger.patchSettings(k.biz, { yearEndMonth: 12 }))); tx(() => ledger.patchSettings(k.biz, { yearEndMonth: 6, incomeTaxPercent: 25 }));
  });
  it("repeating an account's own line keeps it contra", async () => {
    const k = await ready(); tx(() => putAccount(k.biz, "2145", { name: "VAT in", line: "CURRENT_LIABILITIES" }));
    assert.equal(get<{ contra: number }>("SELECT contra FROM accounts WHERE businessId = ? AND code = '2145'", k.biz.id)!.contra, 1);
  });
  it("an id reused for something else is a conflict, not a success", async () => {
    const k = await ready(), a = post(k, "2026-01-05", [["1010", 1], ["4100", -1]], NOW), b = post(k, "2026-01-06", [["1010", 1], ["4100", -1]], NOW), rid = uuid();
    undo(k, a.id, rid); fails("id_conflict", () => undo(k, b.id, rid)); fails("id_conflict", () => undo(k, b.id, b.id));
    fails("id_conflict", () => tx(() => M.postMoney(k.biz, k.staff, M.moneyBody.parse({ id: b.id, kind: "out", date: "2026-01-05", account: "1010", code: "6100", amount: 1, memo: "x" }), NOW)));
    const x = bill(k, {}), y = bill(k, {}), pid = uuid(), pay = (id: string) => tx(() => S.payBill(k.biz, k.staff, id, { id: pid, date: "2026-01-11", account: "1000", amount: 10 }, NOW));
    pay(x.id); assert.equal(pay(x.id).created, false); fails("id_conflict", () => pay(y.id));
    const asset = () => { const id = uuid(); tx(() => F.addAsset(k.biz, k.staff, F.assetBody.parse({ id, name: "A", code: "1530", cost: 100, months: 10, boughtOn: "2026-03-01", account: "1000" }), NOW)); return id; };
    const p = asset(), q = asset(), d = uuid(), sellIt = (id: string) => tx(() => F.disposeAsset(k.biz, k.staff, id, { id: d, date: "2026-03-05", proceeds: 0 }, NOW));
    sellIt(p); assert.equal(sellIt(p).created, false); fails("id_conflict", () => sellIt(q)); assertBalanced(k);
  });
  it("set-up cannot move ahead of depreciation already counted, and opening bills stay once a month is closed", async () => {
    const k = await kit(18); setup(k, "2026-03-01", [{ code: "1530", amount: 1000 }], NOW);
    tx(() => F.addAsset(k.biz, k.staff, F.assetBody.parse({ id: uuid(), name: "A", code: "1530", cost: 1000, months: 10, boughtOn: "2026-02-01", openingDepreciation: 100 }), NOW));
    fails("has_entries", () => setup(k, "2026-01-01", [], NOW));
    const b = bill(k, { opening: true, date: "2026-02-10" }); close(k, "2026-03"); fails("month_closed", () => tx(() => S.deleteBill(k.biz, b.id)));
  });
  it("the tenth person on a part-paid month means everyone is paid together, so SDL is whole", async () => {
    const k = await ready(), hire = () => tx(() => P.putEmployee(k.biz, uuid(), P.employeeBody.parse({ name: "P", salary: 1_000_000, paye: true, nssf: true, startedOn: "2026-01-01" })));
    for (let n = 0; n < 9; n++) hire();
    const pay = () => tx(() => P.runPayroll(k.biz, k.staff, P.payrollBody.parse({ id: uuid(), month: "2026-01", account: "1000" }), NOW)).entry;
    const first = pay(); hire(); fails("sdl_changed", pay); undo(k, first.id); pay(); assert.equal(-bal(k, "2130"), 350_000);
  });
});

describe("statements and limits", () => {
  it("equipment on credit is not cash until its bill is paid", async () => {
    const k = await ready(), b = bill(k, { code: "1520", amount: 1_180, vat: true });
    const cash = (f: string, t: string) => { const c = statements(k.biz, new URLSearchParams(`from=${f}&to=${t}`), NOW).current.cash; assert.equal(c.difference, 0); return [c.assetsBought, c.payablesChange]; };
    assert.deepEqual(cash("2026-01-01", "2026-01-31"), [0, 0]);
    tx(() => S.payBill(k.biz, k.staff, b.id, { id: uuid(), date: "2026-02-02", account: "1000", amount: 590 }, NOW));
    assert.deepEqual(cash("2026-02-01", "2026-02-28"), [-500, -90]); assert.deepEqual(cash("2026-01-01", "2026-02-28"), [-500, -90]);
  });
  it("odd paging is tolerated and a long account keeps its closing balance", async () => {
    const k = await ready();
    for (const q of ["limit=1.5", "offset=1.5", "limit=Infinity", "offset=1e20", "limit=-3"]) ledger.entriesQuery(k.biz, new URLSearchParams(q));
    const e = post(k, "2026-01-05", [["1010", 1], ["4100", -1]], NOW);
    tx(() => { for (let n = 10; n < 5200; n++) run("INSERT INTO entry_lines (entryId, n, businessId, code, amount) VALUES (?,?,?,'1010',?)", e.id, n, k.biz.id, n % 2 ? -1 : 1); });
    const l = ledger.accountLedger(k.biz, "1010", new URLSearchParams("from=2026-01-01&to=2026-01-31"), NOW);
    assert.equal(l.truncated, true); assert.equal(l.lines.length, 5000); assert.equal(l.lines.at(-1)!.balance, l.closing); assert.equal(l.lines[0].balance - l.lines[0].amount, l.opening);
  });
  it("a fault in the books never stops a sale; closing the month puts the day right", async () => {
    const k = await ready(), log = console.error; console.error = () => {};
    run("DELETE FROM accounts WHERE businessId = ? AND code = '4000'", k.biz.id);
    try { assert.equal(sell(k, "2026-01-08").status, "open"); } finally { console.error = log; }
    assert.equal(get<{ status: string }>("SELECT status FROM orders WHERE businessId = ?", k.biz.id)!.status, "paid"); assert.equal(all("SELECT 1 FROM entries WHERE businessId = ? AND source = 'sales'", k.biz.id).length, 0);
    assert.equal(C.checks(k.biz, "2026-01", NOW).find((c) => c.key === "sales")!.status, "fail");
    run("INSERT INTO accounts (businessId, code, name, type, line, system) VALUES (?, '4000', 'Sales', 'INCOME', 'REVENUE', 1)", k.biz.id);
    assert.throws(() => tx(() => C.closeMonth(k.biz, k.staff, { month: "2026-01" }, NOW)), /VAT declared/);                 // sales are right again; only the VAT return is left
    tx(() => ledger.syncSalesDay(k.biz.id, "2026-01-08", NOW)); declare(k, "2026-01");
    assert.equal(tx(() => C.closeMonth(k.biz, k.staff, { month: "2026-01" }, NOW)).closed, true); assertBalanced(k);
  });
});
