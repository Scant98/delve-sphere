import { all, assertBalanced, at, bal, fails, get, kit, ledger, post, run, setup, tx, uuid, type Kit } from "./books-kit.ts";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as P from "../src/server/books/people.ts";
import * as F from "../src/server/books/assets.ts";
import type { Employee } from "../src/lib/books.ts";

const NOW = at("2026-11-20");
const hire = (k: Kit, name: string, salary: number, over: Partial<Employee> = {}, id = uuid()) => {
  tx(() => P.putEmployee(k.biz, id, P.employeeBody.parse({ name, salary, paye: true, nssf: true, startedOn: "2026-01-01", ...over })));
  return id;
};
const off = (k: Kit, employeeId: string, fromDate: string, toDate: string, paid = false, id = uuid()) => {
  tx(() => P.putAbsence(k.biz, id, P.absenceBody.parse({ employeeId, fromDate, toDate, kind: paid ? "annual" : "unpaid", paid })));
  return id;
};
const pay = (k: Kit, month: string, over: object = {}, now = NOW) => tx(() => P.runPayroll(k.biz, k.staff, P.payrollBody.parse({ id: uuid(), month, account: "1000", ...over }), now));
const undo = (k: Kit, id: string, now = NOW) => tx(() => ledger.reverse(k.biz, k.staff, id, { id: uuid(), reason: "wrong" }, now)).entry;
const lines = (e: { lines: { code: string; amount: number }[] }) => Object.fromEntries(e.lines.map((l) => [l.code, l.amount]));
const ready = async (from = "2026-10-01", balances: { code: string; amount: number }[] = [{ code: "1000", amount: 50_000_000 }]) => { const k = await kit(); setup(k, from, balances, NOW); return k; };
const closed = (k: Kit, m: string) => run("INSERT INTO closed_months (businessId, month, closedAt, closedBy) VALUES (?, ?, 1, 'x')", k.biz.id, m);

describe("employees and absences", () => {
  it("validates, upserts, totals salaries and keeps businesses apart", async () => {
    const k = await ready(), o = await ready();
    const unset = await kit();
    fails("books_not_set_up", () => hire(unset, "X", 1));
    fails("books_not_set_up", () => P.people(unset.biz, NOW));
    const id = hire(k, "Asha", 800_000, { job: "Chef", payTo: "CRDB 1" });
    hire(k, "Gone", 500_000, { leftOn: "2026-11-19" }); hire(k, "Soon", 400_000, { startedOn: "2026-12-01" }); hire(k, "Last day", 1_000, { leftOn: "2026-11-20" });
    fails("invalid", () => hire(k, "Bad", 1, { startedOn: "2026-05-02", leftOn: "2026-05-01" }));
    fails("id_conflict", () => hire(o, "Thief", 1, {}, id));
    const again = tx(() => P.putEmployee(k.biz, id, P.employeeBody.parse({ name: "Asha M", salary: 900_000, paye: false, nssf: true, startedOn: "2026-01-01" })));
    assert.deepEqual(again, { view: { id, name: "Asha M", salary: 900_000, paye: false, nssf: true, startedOn: "2026-01-01" }, created: false });
    const v = P.people(k.biz, NOW);
    assert.equal(v.employees.length, 4); assert.equal(v.monthlySalaries, 901_000); assert.equal(P.people(o.biz, NOW).employees.length, 0);
    assert.equal(P.employeeBody.safeParse({ name: "", salary: 1, paye: true, nssf: true, startedOn: "2026-01-01" }).success, false);
    assert.equal(P.employeeBody.safeParse({ name: "a", salary: -1, paye: true, nssf: true, startedOn: "2026-01-01" }).success, false);
    assert.equal(P.employeeBody.safeParse({ name: "a", salary: 1.5, paye: true, nssf: true, startedOn: "2026-02-30" }).success, false);
  });
  it("guards absences: order, length, owner, and months already paid", async () => {
    const k = await ready(), o = await ready();
    const id = hire(k, "Asha", 600_000), them = hire(o, "Other", 1);
    fails("invalid", () => off(k, id, "2026-10-05", "2026-10-04"));
    fails("invalid", () => off(k, id, "2026-01-01", "2027-01-02"));                     // 367 days
    off(k, id, "2025-01-01", "2026-01-01", true);                                       // 366 days
    fails("invalid", () => off(k, them, "2026-10-05", "2026-10-06"));
    assert.equal(P.absenceBody.safeParse({ employeeId: id, fromDate: "2026-10-01", toDate: "2026-10-01", kind: "unpaid", paid: true }).success, false);
    const a = off(k, id, "2026-10-05", "2026-10-06"), leave = off(k, id, "2026-10-20", "2026-10-21", true), gone = off(k, id, "2026-10-28", "2026-10-28");
    fails("id_conflict", () => off(o, them, "2026-10-05", "2026-10-06", false, a));
    fails("not_found", () => tx(() => P.deleteAbsence(o.biz, a)));
    tx(() => P.deleteAbsence(k.biz, gone));
    const r = pay(k, "2026-10").entry;
    const set = (aid: string, over: object) => tx(() => P.putAbsence(k.biz, aid, P.absenceBody.parse({ employeeId: id, fromDate: "2026-10-05", toDate: "2026-10-06", kind: "unpaid", paid: false, ...over })));
    fails("already_paid", () => tx(() => P.deleteAbsence(k.biz, a)));
    fails("already_paid", () => set(a, { toDate: "2026-10-07" }));
    fails("already_paid", () => set(a, { kind: "other", paid: true }));
    fails("already_paid", () => set(a, { fromDate: "2026-12-01", toDate: "2026-12-02" }));
    fails("already_paid", () => set(leave, { fromDate: "2026-10-20", toDate: "2026-10-21" }));
    fails("already_paid", () => off(k, id, "2026-09-30", "2026-10-01"));
    assert.equal(set(a, { note: "sick child" }).view.note, "sick child");                // nothing that changes pay
    assert.equal(set(a, { note: "sick child" }).created, false);
    tx(() => P.deleteAbsence(k.biz, leave));                                             // paid leave never mattered
    off(k, id, "2026-11-01", "2026-11-02");                                              // an unpaid month is free
    undo(k, r.id); tx(() => P.deleteAbsence(k.biz, a));
    assert.equal(P.people(k.biz, NOW).absences.length, 2);
  });
});

describe("payroll", () => {
  it("posts the exact entry and payslip, with unpaid days counted once", async () => {
    const k = await ready("2026-10-01", [{ code: "1000", amount: 5_000_000 }, { code: "1220", amount: 100_000 }]);
    const id = hire(k, "Asha", 930_000);
    off(k, id, "2026-09-25", "2026-10-02"); off(k, id, "2026-10-02", "2026-10-03"); off(k, id, "2026-10-10", "2026-10-20", true);   // 1, 2, 3 Oct
    const v = P.payroll(k.biz, "2026-10", NOW);
    assert.deepEqual([v.headcount, v.sdlApplies, v.due[0].unpaidDays, v.due[0].cut, v.due[0].gross], [1, false, 3, 90_000, 840_000]);
    const e = pay(k, "2026-10", { adjust: [{ employeeId: id, bonus: 60_000, advance: 50_000 }] }).entry;
    // gross 900,000; NSSF 90,000; taxable 810,000; PAYE 68,000 + 25% of 50,000 = 80,500; WCF 4,500; no SDL
    assert.equal(e.date, "2026-10-31"); assert.equal(e.source, "payroll");
    assert.deepEqual(lines(e), { 6000: 900_000, 6020: 90_000, 6022: 4_500, 2100: -80_500, 2110: -180_000, 2120: -4_500, 1220: -50_000, 1000: -679_500 });
    const p = P.payroll(k.biz, "2026-10", NOW);
    assert.equal(p.due.length, 0);
    assert.deepEqual(p.paid, [{ employeeId: id, name: "Asha", month: "2026-10", salary: 930_000, unpaidDays: 3, cut: 90_000, bonus: 60_000, gross: 900_000, nssfEmployee: 90_000, taxable: 810_000,
      paye: 80_500, advance: 50_000, net: 679_500, nssfEmployer: 90_000, wcf: 4_500, sdl: 0, runId: e.id, entryId: e.id }]);
    assert.equal(p.paidTotals.employerCost, 994_500);
    assert.deepEqual(p.owed, { paye: 80_500, nssf: 180_000, wcf: 4_500, sdl: 0, advances: 50_000 });
    hire(k, "Asha", 2_000_000, {}, id);                                                   // a raise leaves the payslip alone
    assert.equal(P.payroll(k.biz, "2026-10", NOW).paid[0].salary, 930_000);
    fails("nothing_due", () => pay(k, "2026-10"));
    assertBalanced(k);
  });
  it("shares the month for a mid-month starter and leaver, and skips those employed on no day", async () => {
    const k = await ready();
    hire(k, "A starter", 620_000, { startedOn: "2026-10-17" }); hire(k, "B leaver", 310_000, { leftOn: "2026-10-01" });
    hire(k, "C before", 1, { leftOn: "2026-09-30" }); hire(k, "D after", 1, { startedOn: "2026-11-01" });
    const id = hire(k, "E off all month", 310_000); off(k, id, "2026-10-01", "2026-10-31");
    const zero = hire(k, "F casual", 0);
    const v = P.payroll(k.biz, "2026-10", NOW);
    assert.deepEqual(v.due.map((s) => [s.name, s.unpaidDays, s.gross]), [["A starter", 16, 300_000], ["B leaver", 30, 10_000]]);   // nothing to pay: not due
    assert.deepEqual([v.headcount, v.dueTotals.gross], [4, 310_000]);
    fails("invalid", () => pay(k, "2026-10", { adjust: [{ employeeId: zero, bonus: 25_000 }] }));
    const e = pay(k, "2026-10").entry;
    assert.equal(lines(e)[6000], 310_000);
    assert.equal(P.payroll(k.biz, "2026-10", NOW).paid.length, 2);                        // no payslip for nothing
    fails("nothing_due", () => pay(k, "2026-10")); assertBalanced(k);
  });
  it("SDL starts at ten employed in the month, and follows the business's switches", async () => {
    const k = await ready();
    for (let i = 0; i < 9; i++) hire(k, `P${i}`, 100_000);
    hire(k, "Left", 100_000, { leftOn: "2026-09-30" });
    assert.equal(P.payroll(k.biz, "2026-10", NOW).sdlApplies, false);
    const tenth = hire(k, "Tenth", 100_000, { startedOn: "2026-10-31", paye: false, nssf: false });
    const v = P.payroll(k.biz, "2026-10", NOW);
    assert.deepEqual([v.headcount, v.sdlApplies, v.dueTotals.sdl], [10, true, 9 * 3_500 + 113]);       // 100,000/31 = 3,226 × 3.5%
    assert.equal(v.due.find((s) => s.employeeId === tenth)!.nssfEmployee, 0);
    assert.equal(P.payroll(k.biz, "2026-10", NOW).due.filter((s) => s.sdl > 0).length, 10);
    tx(() => ledger.patchSettings(k.biz, { payroll: { paye: false, nssf: false, wcf: false, sdl: false } }));
    const e = pay(k, "2026-10").entry;
    assert.deepEqual(lines(e), { 6000: 903_226, 1000: -903_226 }); assertBalanced(k);
  });
  it("pays a late starter in a second run, reverses and runs again", async () => {
    const k = await ready();
    hire(k, "Asha", 200_000, { paye: false, nssf: false });
    tx(() => ledger.patchSettings(k.biz, { payroll: { paye: false, nssf: false, wcf: false, sdl: false } }));
    const first = pay(k, "2026-11").entry;
    assert.equal(first.date, "2026-11-20");                                               // the month is not over: dated today
    hire(k, "Late", 300_000, { startedOn: "2026-11-16" });
    const second = pay(k, "2026-11").entry;
    assert.deepEqual(lines(second), { 6000: 150_000, 1000: -150_000 });
    assert.equal(P.payroll(k.biz, "2026-11", NOW).paid.length, 2);
    undo(k, first.id);
    const v = P.payroll(k.biz, "2026-11", NOW);
    assert.deepEqual([v.due.map((s) => s.name), v.paid.map((s) => s.name)], [["Asha"], ["Late"]]);
    const redo = pay(k, "2026-11").entry;
    assert.notEqual(redo.id, first.id); assert.equal(bal(k, "6000"), 350_000); assert.equal(bal(k, "1000"), 49_650_000); assertBalanced(k);
  });
  it("refuses bad months, accounts, adjustments and other businesses; replays by id", async () => {
    const k = await ready(), o = await ready();
    const id = hire(k, "Asha", 200_000), them = hire(o, "Other", 100_000);
    fails("invalid", () => pay(k, "2026-09")); fails("invalid", () => pay(k, "2026-12"));
    fails("invalid", () => P.payroll(k.biz, "2026-09", NOW)); fails("invalid", () => P.payroll(k.biz, "2026-12", NOW));
    assert.equal(P.payroll(k.biz, undefined, NOW).month, "2026-11");
    fails("invalid", () => pay(k, "2026-10", { account: "4000" })); fails("invalid", () => pay(k, "2026-10", { account: "9999" }));
    fails("invalid", () => pay(k, "2026-10", { adjust: [{ employeeId: them, bonus: 1 }] }));
    fails("invalid", () => pay(k, "2026-10", { adjust: [{ employeeId: id, advance: 180_001 }] }));
    assert.equal(P.payrollBody.safeParse({ id: uuid(), month: "2026-10", account: "1000", adjust: [{ employeeId: id }, { employeeId: id }] }).success, false);
    const b = { id: uuid(), adjust: [{ employeeId: id, advance: 180_000 }] };
    fails("invalid", () => pay(k, "2026-10", b));                                                   // nothing was advanced yet
    post(k, "2026-10-02", [["1220", 180_000], ["1000", -180_000]], NOW);
    const r = pay(k, "2026-10", b);
    assert.deepEqual(lines(r.entry), { 6000: 200_000, 6020: 20_000, 6022: 1_000, 2110: -40_000, 2120: -1_000, 1220: -180_000 });   // net nil: no money line
    const n = all("SELECT 1 FROM entries WHERE businessId = ?", k.biz.id).length;
    const again = pay(k, "2026-10", b);
    assert.equal(again.created, false); assert.deepEqual(again.entry, r.entry);
    fails("id_conflict", () => pay(o, "2026-10", { id: b.id }));
    undo(k, r.entry.id);
    assert.equal(pay(k, "2026-10", b).created, false); assert.equal(P.payroll(k.biz, "2026-10", NOW).paid.length, 0);   // a reversed run is not replayed into being
    assert.equal(all("SELECT 1 FROM entries WHERE businessId = ?", k.biz.id).length, n + 1);
    const man = post(k, "2026-11-01", [["1010", 1], ["4100", -1]], NOW);
    fails("id_conflict", () => pay(k, "2026-10", { id: man.id }));
    closed(k, "2026-10");
    fails("month_closed", () => pay(k, "2026-10")); assertBalanced(k);
    assert.equal(all("SELECT 1 FROM payroll_runs WHERE businessId = ?", k.biz.id).length, 0);      // nothing left behind by a refusal
  });
});

const buy = (k: Kit, over: object = {}, now = NOW) =>
  tx(() => F.addAsset(k.biz, k.staff, F.assetBody.parse({ id: uuid(), name: "Oven", code: "1520", cost: 1_000_000, residual: 0, boughtOn: "2026-10-10", months: 3, account: "1000", ...over }), now)).view;
const charge = (k: Kit, month: string, now = NOW, id = uuid()) => tx(() => F.chargeDepreciation(k.biz, k.staff, { id, month }, now));
const sell = (k: Kit, id: string, date: string, proceeds: number, now = NOW, over: object = {}) =>
  tx(() => F.disposeAsset(k.biz, k.staff, id, F.disposeBody.parse({ id: uuid(), date, proceeds, account: proceeds ? "1010" : null, ...over }), now)).view;
const agree = (k: Kit, now = NOW) => { const v = F.assets(k.biz, undefined, now); assert.deepEqual(v.register, v.ledger); return v; };

describe("assets", () => {
  it("registers with and without a purchase entry, validates and replays", async () => {
    const k = await ready("2026-10-01", [{ code: "1000", amount: 5_000_000 }, { code: "1500", amount: 600_000 }, { code: "1505", amount: 100_000 }]), o = await ready();
    const a = buy(k);
    assert.deepEqual(lines(ledger.entry(k.biz, a.entryId!)), { 1520: 1_000_000, 1000: -1_000_000 });
    assert.deepEqual([a.className, a.netBookValue, a.monthlyCharge, a.entryId], ["Kitchen equipment, at cost", 1_000_000, 333_334, a.id]);
    const old = buy(k, { name: "Chairs", code: "1500", cost: 600_000, boughtOn: "2025-01-01", months: 60, openingDepreciation: 100_000, account: null });
    assert.equal(old.entryId, undefined); assert.equal(old.netBookValue, 500_000);
    const v = agree(k);
    assert.deepEqual(v.register, { cost: 1_600_000, depreciation: 100_000, netBookValue: 1_500_000 });
    assert.deepEqual(v.classes.map((c) => c.code), ["1500", "1510", "1520", "1530", "1540", "1550"]);
    assert.equal(tx(() => F.addAsset(k.biz, k.staff, F.assetBody.parse({ ...a, account: "1000" }), NOW)).created, false); assert.equal(bal(k, "1520"), 1_000_000);
    fails("id_conflict", () => buy(o, { id: a.id }));
    for (const bad of [{ code: "1525" }, { code: "1000" }, { code: "9999" }, { residual: 1_000_000 }, { boughtOn: "2026-11-21" }, { boughtOn: "2026-09-30" }, { openingDepreciation: 5 }, { account: "4000" },
      { account: null, boughtOn: "2026-09-01", openingDepreciation: 1_000_001 }, { account: null, boughtOn: "2026-10-01", openingDepreciation: 5 }]) fails("invalid", () => buy(k, bad));
    fails("not_found", () => F.asset(o.biz, a.id)); fails("not_found", () => sell(o, a.id, "2026-11-01", 1));
    closed(k, "2026-10");
    fails("month_closed", () => buy(k)); assertBalanced(k);
  });
  it("ceil depreciation ends at exactly cost less residual, in month order, with one entry per month", async () => {
    const k = await ready();
    const late = at("2027-03-15");
    const a = buy(k, { residual: 100_000, months: 4 }), b = buy(k, { name: "Laptop", code: "1530", cost: 1_000, months: 3, boughtOn: "2026-11-30", account: null }, late);
    fails("earlier_month_due", () => charge(k, "2026-11", late));
    assert.deepEqual(lines(charge(k, "2026-10").entry), { 6400: 225_000, 1525: -225_000 });
    fails("nothing_due", () => charge(k, "2026-10"));
    fails("invalid", () => charge(k, "2026-09")); fails("invalid", () => charge(k, "2026-12"));
    const e = charge(k, "2026-11", late).entry;
    assert.equal(e.date, "2026-11-30"); assert.deepEqual(e.lines.map((l) => [l.code, l.amount, l.note]), [["6400", 334, "Laptop"], ["6400", 225_000, "Oven"], ["1525", -225_000, undefined], ["1535", -334, undefined]]);
    const view = F.assets(k.biz, "2026-11", late);
    assert.deepEqual([view.due, view.dueTotal, view.charged], [[], 0, 225_334]);
    for (const m of ["2026-12", "2027-01"]) charge(k, m, late);
    assert.deepEqual(F.assets(k.biz, "2027-02", late).due, []);
    assert.deepEqual([F.asset(k.biz, a.id).netBookValue, F.asset(k.biz, b.id).netBookValue], [100_000, 0]);
    assert.deepEqual(all("SELECT amount FROM depreciations WHERE assetId = ? ORDER BY month", b.id).map((r) => r.amount), [334, 334, 332]);
    fails("nothing_due", () => charge(k, "2027-02", late)); assertBalanced(k);
  });
  it("opening depreciation caps the charge; a mid-month start still charges the first month; a mid-month run is dated today", async () => {
    const k = await ready("2026-11-05", [{ code: "1500", amount: 600_000 }, { code: "1505", amount: 595_000 }]);
    buy(k, { name: "Chairs", code: "1500", cost: 600_000, boughtOn: "2021-11-01", months: 60, openingDepreciation: 595_000, account: null });
    const e = charge(k, "2026-11").entry;
    assert.equal(e.date, "2026-11-20"); assert.deepEqual(lines(e), { 6400: 5_000, 1505: -5_000 });
    assert.equal(agree(k).register.netBookValue, 0); assertBalanced(k);
  });
  it("reverses and redoes a charge, a purchase and a disposal; replays by id; a later asset is charged alone", async () => {
    const k = await ready();
    const a = buy(k), id = uuid();
    const e = charge(k, "2026-10", NOW, id).entry;
    assert.equal(charge(k, "2026-10", NOW, id).created, false);
    buy(k, { name: "Fridge", cost: 300, boughtOn: "2026-10-30" });
    assert.deepEqual(lines(charge(k, "2026-10").entry), { 6400: 100, 1525: -100 });
    charge(k, "2026-11");
    fails("not_reversible", () => undo(k, e.id));                                         // November stands on it
    fails("not_reversible", () => undo(k, a.entryId!));
    undo(k, get<{ entryId: string }>("SELECT entryId FROM depreciations WHERE assetId = ? AND month = '2026-11'", a.id)!.entryId);
    undo(k, e.id);
    assert.equal(F.asset(k.biz, a.id).depreciation, 0);
    charge(k, "2026-10"); charge(k, "2026-11");
    assert.equal(F.asset(k.biz, a.id).depreciation, 666_668); agree(k);
    const c = buy(k, { name: "Mistake", cost: 5_000 });
    undo(k, c.entryId!); fails("not_found", () => F.asset(k.biz, c.id)); agree(k);
    fails("id_conflict", () => buy(k, { id: c.id }));                                     // its entry still exists
    assertBalanced(k);
  });
  it("posts gain, loss and write-off, and reverses a disposal", async () => {
    const k = await ready();
    const a = buy(k), b = buy(k, { name: "Mixer", cost: 90_000, months: 9 });
    fails("earlier_month_due", () => sell(k, a.id, "2026-11-05", 1));
    charge(k, "2026-10");
    fails("invalid", () => sell(k, a.id, "2026-10-09", 1)); fails("invalid", () => sell(k, a.id, "2026-11-21", 1)); fails("invalid", () => sell(k, a.id, "2026-11-05", 1, NOW, { account: "4000" })); fails("invalid", () => sell(k, a.id, "2026-11-05", 1, NOW, { account: null }));
    fails("depreciation_after", () => sell(k, a.id, "2026-10-31", 1));
    const id = uuid(), sold = sell(k, a.id, "2026-11-05", 700_000, NOW, { id });
    assert.deepEqual(lines(ledger.entry(k.biz, id)), { 1010: 700_000, 1525: 333_334, 1520: -1_000_000, 4110: -33_334 });
    assert.deepEqual([sold.disposedOn, sold.proceeds, sold.disposalEntryId, sold.netBookValue], ["2026-11-05", 700_000, id, 0]);
    assert.deepEqual(sell(k, a.id, "2026-11-05", 700_000, NOW, { id }), sold);
    fails("already_disposed", () => sell(k, a.id, "2026-11-06", 1));
    assert.deepEqual(F.assets(k.biz, "2026-11", NOW).due.map((d) => d.name), ["Mixer"]);  // nothing for the month it went
    agree(k);
    const dep = get<{ entryId: string }>("SELECT entryId FROM depreciations WHERE assetId = ?", a.id)!.entryId;
    fails("not_reversible", () => undo(k, dep)); fails("not_reversible", () => undo(k, a.entryId!));
    undo(k, id);
    assert.equal(F.asset(k.biz, a.id).netBookValue, 666_666); agree(k);
    sell(k, a.id, "2026-11-06", 600_000);
    assert.equal(bal(k, "4110"), 66_666);                                                 // a loss
    sell(k, b.id, "2026-11-06", 0);
    assert.equal(bal(k, "4110"), 66_666 + 80_000); assert.equal(bal(k, "1520"), 0); assert.equal(bal(k, "1525"), 0); agree(k); assertBalanced(k);
  });
  it("skips months that closed uncharged; straight line ends later", async () => {
    const k = await ready();
    closed(k, "2026-10");
    const a = buy(k, { account: null });
    assert.deepEqual(F.assets(k.biz, "2026-10", NOW).due, []);
    fails("month_closed", () => charge(k, "2026-10"));
    charge(k, "2026-11");
    assert.equal(F.asset(k.biz, a.id).depreciation, 333_334);
    const later = at("2027-02-10");
    for (const m of ["2026-12", "2027-01"]) charge(k, m, later);
    assert.equal(F.asset(k.biz, a.id).depreciation, 1_000_000);
    const b = buy(k, { name: "Late", account: null });                                    // sold without ever being charged in the closed month
    charge(k, "2026-11"); assert.equal(sell(k, b.id, "2026-12-03", 0, later, {}).disposedOn, "2026-12-03"); assertBalanced(k);
  });
});

describe("assets already in the books", () => {
  it("an unposted registration can be taken off; a posted or depreciated one cannot", async () => {
    const { deleteAsset, addAsset, chargeDepreciation } = await import("../src/server/books/assets.ts");
    const k = await kit(); setup(k, "2026-10-01", [{ code: "1520", amount: 900 }], at("2026-11-20"));
    const base = { name: "Oven", code: "1520", cost: 900, residual: 0, boughtOn: "2026-09-01", months: 9, openingDepreciation: 0 };
    const now = at("2026-11-20"), a = uuid(), b = uuid();
    tx(() => addAsset(k.biz, k.staff, { ...base, id: a }, now));
    tx(() => deleteAsset(k.biz, a));
    tx(() => addAsset(k.biz, k.staff, { ...base, id: b }, now));
    tx(() => chargeDepreciation(k.biz, k.staff, { id: uuid(), month: "2026-10" }, now));
    fails("not_reversible", () => tx(() => deleteAsset(k.biz, b)));
  });
});
