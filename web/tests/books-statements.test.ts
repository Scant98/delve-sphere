import { all, assertBalanced, at, bal, fails, kit, ledger, post, run, sell, setup, tx, uuid, type Kit } from "./books-kit.ts";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Source, StatementGroup, Statements } from "../src/lib/books.ts";
import { accounts, putAccount } from "../src/server/books/chart.ts";
import { statements } from "../src/server/books/statements.ts";

const NOW = at("2026-12-31");
const raw = (k: Kit, source: Source, day: string, lines: [string, number][]) =>
  tx(() => ledger.postEntry(k.biz, k.staff, { id: uuid(), date: day, memo: "test", source, lines: lines.map(([code, amount]) => ({ code, amount })) }, NOW));
const undo = (k: Kit, id: string) => tx(() => ledger.reverse(k.biz, k.staff, id, { id: uuid(), reason: "undo" }, NOW)).entry;
const close = (k: Kit, month: string) => run("INSERT INTO closed_months (businessId, month, closedAt, closedBy) VALUES (?, ?, 1, 'x')", k.biz.id, month);
const get = (k: Kit, query: string, now = NOW) => statements(k.biz, new URLSearchParams(query), now);
const cur = (k: Kit, from: string, to: string) => get(k, `from=${from}&to=${to}`).current;
const rows = (g: StatementGroup) => g.rows.map((r) => [r.code, r.value]);

/** Every check that must hold for any ledger and any range, recomputed from raw lines where possible. */
function sound(k: Kit, s: Statements) {
  const at = `${s.from}..${s.to}`;
  assert.equal(s.balance.difference, 0, `balance ${at}`); assert.equal(s.cash.difference, 0, `cash ${at}`); assert.equal(s.equity.difference, 0, `equity ${at}`);
  assert.equal(s.trial.debit, s.trial.credit, `trial ${at}`);
  const scalar = (sql: string, ...p: string[]) => (all<{ s: number }>(`SELECT COALESCE(SUM(l.amount), 0) s FROM entry_lines l JOIN entries e ON e.id = l.entryId JOIN accounts a ON a.businessId = l.businessId AND a.code = l.code WHERE l.businessId = ? AND ${sql}`, k.biz.id, ...p)[0].s);
  assert.equal(s.cash.opening, scalar("a.line = 'CASH' AND e.date < ?", s.from)); assert.equal(s.cash.closing, scalar("a.line = 'CASH' AND e.date <= ?", s.to));
  assert.equal(s.income.netProfit, 0 - scalar("a.type IN ('INCOME','EXPENSE') AND e.date >= ? AND e.date <= ?", s.from, s.to));
  assert.equal(s.balance.totalAssets, scalar("a.type = 'ASSET' AND e.date <= ?", s.to)); assert.equal(s.balance.totalLiabilities, 0 - scalar("a.type = 'LIABILITY' AND e.date <= ?", s.to));
  assert.equal(s.cash.operating + s.cash.investing + s.cash.financing, s.cash.net); assert.equal(s.equity.closing, s.balance.totalEquity);
  assert.equal(s.cash.capital, s.equity.capital + s.equity.broughtForward);
  for (const r of [...s.ppe.rows, s.ppe.total]) {
    assert.equal(r.costOpening + r.additions - r.disposals, r.costClosing); assert.equal(r.depOpening + r.charge - r.depRemoved, r.depClosing); assert.equal(r.costClosing - r.depClosing, r.netBookValue);
  }
  assert.equal(s.ppe.total.netBookValue, s.balance.nonCurrentAssets.total, `ppe ${at}`);
  const trial = new Map(s.trial.rows.map((r) => [r.code, r.debit - r.credit]));
  assert.equal(0 - (trial.get("3100") ?? 0), s.balance.retainedEarlier); assert.deepEqual([...trial.keys()], [...trial.keys()].sort());
  for (const r of s.trial.rows) assert.ok(r.debit >= 0 && r.credit >= 0 && (r.debit === 0) !== (r.credit === 0));
  const groups = [s.income.revenue, s.income.costOfSales, s.income.otherIncome, ...s.income.expenses, s.income.tax, s.balance.nonCurrentAssets, ...s.balance.currentAssets, s.balance.currentLiabilities, s.balance.nonCurrentLiabilities, s.balance.capital, s.balance.drawings];
  for (const g of groups) {
    assert.equal(g.total, g.rows.reduce((t, r) => t + r.value, 0)); assert.ok(g.rows.every((r) => r.value !== 0));
    assert.deepEqual(g.rows.map((r) => r.code), g.rows.map((r) => r.code).sort());
  }
  JSON.stringify(s, (key, v) => { if (typeof v === "number") assert.ok(Number.isFinite(v) && !Object.is(v, -0) && (Number.isInteger(v) || key.endsWith("Margin") || key.endsWith("Ratio") || key === "staffToRevenue"), `${key} = ${v}`); return v; });
}

/** November 2026 at a small café; the figures asserted below are worked out by hand. */
async function november() {
  const k = await kit();
  setup(k, "2026-11-01", [
    { code: "1000", amount: 5_000_000 }, { code: "1010", amount: 200_000 }, { code: "1100", amount: 800_000 }, { code: "1520", amount: 3_000_000 }, { code: "1525", amount: 600_000 },
    { code: "1530", amount: 1_000_000 }, { code: "1535", amount: 400_000 }, { code: "2000", amount: 700_000 }, { code: "2060", amount: 500_000 }, { code: "2200", amount: 1_500_000 }, { code: "3000", amount: 4_000_000 },
  ], at("2026-11-01"));                                                                                                  // balances to 2,300,000 in 3100
  const p = { ...k.products[0], price: 11_800 };
  run("UPDATE products SET price = 11800 WHERE id = ?", p.id);
  sell(k, "2026-11-10", 50, undefined, p); sell(k, "2026-11-11", 50, [{ method: "mpesa", amount: 590_000 }], p);
  const keep: [Source, string, [string, number][]][] = [
    ["money", "2026-11-12", [["4090", 20_000], ["2140", 3_600], ["1010", -23_600]]],
    ["bill", "2026-11-02", [["5000", 300_000], ["2145", 54_000], ["2000", -354_000]]],
    ["bill_payment", "2026-11-20", [["2000", 400_000], ["1000", -400_000]]],
    ["stock", "2026-11-30", [["5090", 150_000], ["1100", -150_000]]],
    ["money", "2026-11-05", [["1220", 30_000], ["1010", -30_000]]],
    ["payroll", "2026-11-30", [["6000", 200_000], ["6020", 20_000], ["2110", -40_000], ["2100", -8_000], ["1220", -10_000], ["1000", -162_000]]],
    ["money", "2026-11-01", [["1210", 120_000], ["1000", -120_000]]],
    ["manual", "2026-11-30", [["6100", 40_000], ["1210", -40_000]]],
    ["asset", "2026-11-15", [["1530", 600_000], ["1000", -600_000]]],
    ["bill", "2026-11-16", [["1520", 500_000], ["2000", -500_000]]],
    ["depreciation", "2026-11-30", [["6400", 70_000], ["1525", -50_000], ["1535", -20_000]]],
    ["disposal", "2026-11-25", [["1000", 350_000], ["1525", 100_000], ["1520", -400_000], ["4110", -50_000]]],
    ["disposal", "2026-11-26", [["1010", 40_000], ["1535", 200_000], ["4110", 60_000], ["1530", -300_000]]],
    ["money", "2026-11-27", [["2060", 100_000], ["6310", 15_000], ["1000", -115_000]]],
    ["manual", "2026-11-30", [["2200", 200_000], ["2060", -200_000]]],
    ["money", "2026-11-28", [["3200", 150_000], ["1000", -150_000]]],
    ["money", "2026-11-03", [["1000", 250_000], ["3000", -250_000]]],
    ["tax", "2026-11-30", [["7000", 30_000], ["2150", -30_000]]],
    ["money", "2026-11-30", [["2150", 12_000], ["1000", -12_000]]],
    ["transfer", "2026-11-29", [["1000", 500_000], ["6300", 5_000], ["1031", -505_000]]],
    ["money", "2026-11-18", [["1010", 25_000], ["4100", -25_000]]],
  ];
  for (const e of keep) raw(k, ...e);
  return { k, keep };
}
const NOVEMBER = (s: Statements) => {
  const { income: i, balance: b, cash: c } = s;
  assert.deepEqual(rows(i.revenue), [["4000", 1_000_000], ["4090", -20_000]]); assert.equal(i.revenue.total, 980_000);
  assert.deepEqual(rows(i.costOfSales), [["5000", 300_000], ["5090", 150_000]]); assert.equal(i.grossProfit, 530_000);
  assert.deepEqual(rows(i.otherIncome), [["4100", 25_000], ["4110", -10_000]]);
  assert.deepEqual(i.expenses.map((g) => [g.line, g.total]), [["STAFF_COSTS", 220_000], ["ADMIN_EXPENSES", 40_000], ["FINANCE_COSTS", 20_000], ["DEPRECIATION", 70_000]]);
  assert.deepEqual([i.totalExpenses, i.profitBeforeTax, i.tax.total, i.netProfit], [350_000, 195_000, 30_000, 165_000]);
  assert.deepEqual(rows(b.nonCurrentAssets), [["1520", 3_100_000], ["1525", -550_000], ["1530", 1_300_000], ["1535", -220_000]]);
  assert.deepEqual(b.currentAssets.map((g) => [g.line, g.total]), [["INVENTORY", 650_000], ["RECEIVABLES", 0], ["CURRENT_ASSETS", 100_000], ["CASH", 5_427_400]]);
  assert.deepEqual(rows(b.currentAssets[3]), [["1000", 4_541_000], ["1010", 801_400], ["1031", 85_000]]);
  assert.deepEqual([b.totalCurrentAssets, b.totalAssets], [6_177_400, 9_807_400]);
  assert.deepEqual(rows(b.currentLiabilities), [["2000", 1_154_000], ["2060", 600_000], ["2100", 8_000], ["2110", 40_000], ["2140", 176_400], ["2145", -54_000], ["2150", 18_000]]);
  assert.deepEqual([b.currentLiabilities.total, b.nonCurrentLiabilities.total, b.totalLiabilities], [1_942_400, 1_300_000, 3_242_400]);
  assert.deepEqual([b.asOf, b.capital.total, b.retainedEarlier, b.profitThisYear, b.drawings.total, b.totalEquity, b.difference], ["2026-11-30", 4_250_000, 2_300_000, 165_000, -150_000, 6_565_000, 0]);
  assert.deepEqual(c, {
    profitBeforeTax: 195_000, depreciation: 70_000, disposalGain: -10_000, stockChange: 150_000, receivablesChange: -100_000, payablesChange: 624_400, taxPaid: -12_000, operating: 937_400,
    assetsBought: -1_100_000, assetsSold: 390_000, investing: -710_000, capital: 250_000, drawings: -150_000, loans: -100_000, financing: 0,
    net: 227_400, opening: 5_200_000, closing: 5_427_400, difference: 0,
  });
  assert.deepEqual(s.equity, { opening: 6_300_000, capital: 250_000, broughtForward: 0, profit: 165_000, drawings: -150_000, closing: 6_565_000, difference: 0 });
  assert.deepEqual(s.trial.rows.map((r) => [r.code, r.debit, r.credit]), [
    ["1000", 4_541_000, 0], ["1010", 801_400, 0], ["1031", 85_000, 0], ["1100", 650_000, 0], ["1210", 80_000, 0], ["1220", 20_000, 0], ["1520", 3_100_000, 0], ["1525", 0, 550_000],
    ["1530", 1_300_000, 0], ["1535", 0, 220_000], ["2000", 0, 1_154_000], ["2060", 0, 600_000], ["2100", 0, 8_000], ["2110", 0, 40_000], ["2140", 0, 176_400], ["2145", 54_000, 0], ["2150", 0, 18_000],
    ["2200", 0, 1_300_000], ["3000", 0, 4_250_000], ["3100", 0, 2_300_000], ["3200", 150_000, 0], ["4000", 0, 1_000_000], ["4090", 20_000, 0], ["4100", 0, 25_000], ["4110", 10_000, 0],
    ["5000", 300_000, 0], ["5090", 150_000, 0], ["6000", 200_000, 0], ["6020", 20_000, 0], ["6100", 40_000, 0], ["6300", 5_000, 0], ["6310", 15_000, 0], ["6400", 70_000, 0], ["7000", 30_000, 0],
  ]);
  assert.deepEqual([s.trial.debit, s.trial.credit], [11_641_400, 11_641_400]);
  assert.deepEqual(s.ppe.rows, [
    { code: "1520", name: "Kitchen equipment", costOpening: 3_000_000, additions: 500_000, disposals: 400_000, costClosing: 3_100_000, depOpening: 600_000, charge: 50_000, depRemoved: 100_000, depClosing: 550_000, netBookValue: 2_550_000 },
    { code: "1530", name: "Computers", costOpening: 1_000_000, additions: 600_000, disposals: 300_000, costClosing: 1_300_000, depOpening: 400_000, charge: 20_000, depRemoved: 200_000, depClosing: 220_000, netBookValue: 1_080_000 },
  ]);
  assert.deepEqual(s.ppe.total, { costOpening: 4_000_000, additions: 1_100_000, disposals: 700_000, costClosing: 4_400_000, depOpening: 1_000_000, charge: 70_000, depRemoved: 300_000, depClosing: 770_000, netBookValue: 3_630_000 });
  assert.deepEqual(s.ratios, { grossMargin: 54.1, netMargin: 16.8, staffToRevenue: 22.4, currentRatio: 3.18 });
};

describe("a whole month, by hand", () => {
  it("every figure of every statement", async () => {
    const { k } = await november();
    const r = get(k, "from=2026-11-01&to=2026-11-30");
    assert.deepEqual(r.range, { from: "2026-11-01", to: "2026-11-30" }); assert.equal("compare" in r, false); assert.equal("prior" in r, false);
    NOVEMBER(r.current); sound(k, r.current); assertBalanced(k);
    // The month's parts add back to the whole, wherever it is cut.
    for (const cut of ["2026-11-01", "2026-11-14", "2026-11-25", "2026-11-29"]) {
      const a = cur(k, "2026-11-01", cut), b = cur(k, ledger.addDays(cut, 1), "2026-11-30");
      sound(k, a); sound(k, b);
      for (const key of ["profitBeforeTax", "depreciation", "disposalGain", "stockChange", "receivablesChange", "payablesChange", "taxPaid", "assetsBought", "assetsSold", "capital", "drawings", "loans", "net"] as const)
        assert.equal(a.cash[key] + b.cash[key], r.current.cash[key], `${key} cut at ${cut}`);
      assert.equal(a.cash.closing, b.cash.opening); assert.equal(a.equity.closing, b.equity.opening);
      for (const key of ["additions", "disposals", "charge", "depRemoved"] as const) assert.equal(a.ppe.total[key] + b.ppe.total[key], r.current.ppe.total[key]);
    }
  });
  it("posting and reversing one of every kind changes nothing", async () => {
    const { k, keep } = await november();
    for (const e of keep) undo(k, raw(k, ...e).id);
    undo(k, raw(k, "count", "2026-11-30", [["6195", 700], ["1010", -700]]).id);
    undo(k, raw(k, "vat", "2026-11-30", [["2140", 176_400], ["2145", -54_000], ["2147", -122_400]]).id);
    undo(k, raw(k, "asset", "2026-11-30", [["1550", 9_000_000], ["1000", -9_000_000]]).id);       // a class that nets to nothing stays off the schedule
    undo(k, raw(k, "manual", "2026-11-30", [["1500", 5], ["1505", -5]]).id);
    const s = cur(k, "2026-11-01", "2026-11-30");
    NOVEMBER(s); sound(k, s);
  });
  it("a VAT return only moves VAT between liabilities", async () => {
    const { k } = await november(), before = cur(k, "2026-11-01", "2026-11-30");
    raw(k, "vat", "2026-11-30", [["2140", 176_400], ["2145", -54_000], ["2147", -122_400]]);
    const s = cur(k, "2026-11-01", "2026-11-30");
    assert.deepEqual(s.cash, before.cash); assert.deepEqual(s.income, before.income); assert.equal(s.balance.totalLiabilities, before.balance.totalLiabilities);
  });
  it("a quiet month carries everything forward", async () => {
    const { k } = await november(), s = cur(k, "2026-12-01", "2026-12-31");
    sound(k, s);
    assert.deepEqual([s.income.netProfit, s.cash.net, s.cash.opening, s.balance.profitThisYear, s.equity.opening], [0, 0, 5_427_400, 165_000, 6_565_000]);
    assert.deepEqual(s.ratios, { grossMargin: null, netMargin: null, staffToRevenue: null, currentRatio: 3.18 }); assert.deepEqual(s.income.revenue.rows, []);
    assert.deepEqual(s.ppe.rows.map((r) => [r.additions, r.disposals, r.charge, r.depRemoved]), [[0, 0, 0, 0], [0, 0, 0, 0]]);
  });
});

describe("equipment", () => {
  it("a purchase reversed after its month closed is a negative addition, not a disposal; depreciation likewise", async () => {
    const k = await kit(); setup(k, "2026-10-01", [{ code: "1000", amount: 1_000 }], NOW);
    const buy = raw(k, "manual", "2026-10-05", [["1500", 400], ["1000", -400]]), wear = raw(k, "manual", "2026-10-31", [["6400", 30], ["1505", -30]]);
    close(k, "2026-10");
    assert.equal(undo(k, buy.id).date, "2026-12-31"); undo(k, wear.id);
    const s = cur(k, "2026-12-01", "2026-12-31"); sound(k, s);
    assert.deepEqual(s.ppe.rows.map((r) => [r.costOpening, r.additions, r.disposals, r.costClosing, r.depOpening, r.charge, r.depRemoved, r.depClosing]), [[400, -400, 0, 0, 30, -30, 0, 0]]);
    assert.deepEqual([s.cash.assetsBought, s.cash.assetsSold, s.cash.depreciation], [400, 0, -30]);
    const both = cur(k, "2026-10-01", "2026-12-31"); sound(k, both);
    assert.deepEqual(both.ppe.rows, []); assert.deepEqual([both.cash.assetsBought, both.cash.net], [0, 0]);
  });
  it("a disposal with catch-up depreciation and VAT on the proceeds: proceeds exclude VAT, nothing leaks into purchases", async () => {
    const k = await kit(); setup(k, "2026-11-01", [{ code: "1500", amount: 1_000 }, { code: "1505", amount: 300 }], NOW);
    const d = raw(k, "disposal", "2026-11-10", [["6400", 50], ["1505", -50], ["1010", 826], ["2140", -126], ["1505", 350], ["1500", -1_000], ["4110", -50]]);
    const s = cur(k, "2026-11-01", "2026-11-30"); sound(k, s);
    assert.deepEqual([s.cash.assetsBought, s.cash.assetsSold, s.cash.disposalGain, s.cash.depreciation, s.cash.payablesChange, s.cash.net], [0, 700, 50, 50, 126, 826]);
    assert.deepEqual(s.ppe.rows.map((r) => [r.additions, r.disposals, r.charge, r.depRemoved, r.netBookValue]), [[0, 1_000, 50, 350, 0]]);
    undo(k, d.id);
    const u = cur(k, "2026-11-01", "2026-11-30"); sound(k, u);
    assert.deepEqual([u.cash.assetsBought, u.cash.assetsSold, u.cash.disposalGain, u.ppe.total.disposals, u.ppe.total.netBookValue], [0, 0, 0, 0, 700]);
  });
  it("4110 posted by hand is ordinary other income, not a disposal", async () => {
    const k = await kit(); setup(k, "2026-11-01", [], NOW);
    post(k, "2026-11-10", [["1010", 90], ["4110", -90]]);
    const s = cur(k, "2026-11-01", "2026-11-30"); sound(k, s);
    assert.deepEqual([s.cash.disposalGain, s.cash.assetsSold, s.cash.operating], [0, 0, 90]);
  });
  it("buying a class this period on credit, and selling another with no depreciation at a loss for nothing", async () => {
    const k = await kit(); setup(k, "2026-11-01", [{ code: "1510", amount: 500 }], NOW);
    raw(k, "bill", "2026-11-02", [["1550", 800], ["2145", 144], ["2000", -944]]);
    raw(k, "disposal", "2026-11-03", [["4110", 500], ["1510", -500]]);
    const s = cur(k, "2026-11-01", "2026-11-30"); sound(k, s);
    assert.deepEqual([s.cash.assetsBought, s.cash.assetsSold, s.cash.payablesChange, s.cash.operating, s.cash.net], [-800, 0, 800, 800, 0]);
  });
});

describe("financial years", () => {
  it("December year end: profit folds into retained earnings on 1 January, in the balance sheet and the trial balance", async () => {
    const k = await kit(); setup(k, "2025-11-01", [{ code: "1000", amount: 500 }], NOW);
    post(k, "2025-12-31", [["1010", 100], ["4100", -100]]); post(k, "2026-01-01", [["6100", 30], ["1010", -30]]); post(k, "2026-02-01", [["3100", 7], ["3000", -7]]);
    const tb = (s: Statements, code: string) => { const r = s.trial.rows.find((x) => x.code === code); return r ? r.debit - r.credit : 0; };
    const a = cur(k, "2025-12-01", "2025-12-31"), b = cur(k, "2026-01-01", "2026-01-01"), c = cur(k, "2025-11-01", "2026-12-31");
    for (const s of [a, b, c]) sound(k, s);
    assert.deepEqual([a.balance.retainedEarlier, a.balance.profitThisYear, tb(a, "3100"), tb(a, "4100")], [500, 100, -500, -100]);
    assert.deepEqual([b.balance.retainedEarlier, b.balance.profitThisYear, tb(b, "3100"), tb(b, "4100"), tb(b, "6100")], [600, -30, -600, 0, 30]);
    assert.deepEqual([c.income.netProfit, c.balance.retainedEarlier, c.balance.profitThisYear, tb(c, "3100"), c.equity.broughtForward, c.equity.capital, c.cash.capital], [70, 593, -30, -593, -7, 7, 0]);
  });
  it("June year end", async () => {
    const k = await kit(); setup(k, "2025-01-01", [], NOW, 6);
    post(k, "2025-06-30", [["1010", 100], ["4100", -100]]); post(k, "2025-07-01", [["1010", 20], ["4100", -20]]); post(k, "2026-06-30", [["1010", 3], ["4100", -3]]);
    const of = (to: string) => { const s = cur(k, "2025-01-01", to); sound(k, s); return [s.balance.retainedEarlier, s.balance.profitThisYear]; };
    assert.deepEqual(of("2025-06-30"), [0, 100]); assert.deepEqual(of("2025-07-01"), [100, 20]); assert.deepEqual(of("2025-12-31"), [100, 20]);
    assert.deepEqual(of("2026-06-30"), [100, 23]); assert.deepEqual(of("2026-07-01"), [123, 0]);
    assert.equal(cur(k, "2026-07-01", "2026-07-31").trial.rows.some((r) => r.code === "4100"), false);
  });
});

describe("ranges", () => {
  it("defaults, clamping and refusals", async () => {
    const k = await kit();
    fails("books_not_set_up", () => get(k, ""));
    setup(k, "2026-11-10", [{ code: "1000", amount: 900 }, { code: "1520", amount: 300 }, { code: "1525", amount: 100 }, { code: "2200", amount: 250 }], NOW);
    assert.deepEqual(get(k, "", at("2026-12-20")).range, { from: "2026-12-01", to: "2026-12-20" });
    assert.deepEqual(get(k, "", at("2026-11-20")).range, { from: "2026-11-10", to: "2026-11-20" });
    assert.deepEqual(get(k, "from=2026-12-05", at("2026-12-20")).range, { from: "2026-12-05", to: "2026-12-20" });
    assert.deepEqual(get(k, "to=2026-12-31", at("2026-12-20")).range, { from: "2026-12-01", to: "2026-12-31" });   // month not over
    const s = get(k, "from=2026-01-01&to=2026-11-30");
    assert.deepEqual(s.range, { from: "2026-11-10", to: "2026-11-30" }); assert.equal(s.current.from, "2026-11-10"); sound(k, s.current);
    assert.deepEqual([s.current.cash.opening, s.current.cash.assetsBought, s.current.cash.capital, s.current.cash.net, s.current.equity.opening, s.current.ppe.total.additions], [900, 0, 0, 0, 850, 0]);
    assert.equal(get(k, "from=2026-11-10&to=2026-11-10").current.balance.totalAssets, 1_100);
    for (const bad of ["from=2026-11-30&to=2026-11-29", "to=2026-11-09", "from=2026-10-01&to=2026-11-09", "from=2016-11-30&to=2026-11-30", "from=2026-02-30", "to=x", "compare=last", "from=2027-01-01"])
      fails("invalid", () => get(k, bad));
    assert.equal(get(k, "from=2016-12-01&to=2026-11-30").range.from, "2026-11-10");
    assert.equal(get(k, "from=2026-11-10&to=2036-11-09").current.balance.difference, 0);
  });
  it("comparison ranges", async () => {
    const k = await kit(); setup(k, "2020-01-01", [], NOW);
    const cmp = (from: string, to: string, compare: string) => { const r = get(k, `from=${from}&to=${to}&compare=${compare}`); assert.deepEqual(r.compare && { from: r.prior!.from, to: r.prior!.to }, r.compare); return r.compare && `${r.compare.from} ${r.compare.to}`; };
    assert.equal(cmp("2026-11-01", "2026-11-30", "none"), undefined);
    for (const [from, to, previous, year] of [
      ["2026-11-01", "2026-11-30", "2026-10-01 2026-10-31", "2025-11-01 2025-11-30"],
      ["2026-03-01", "2026-03-31", "2026-02-01 2026-02-28", "2025-03-01 2025-03-31"],
      ["2026-01-01", "2026-03-31", "2025-10-01 2025-12-31", "2025-01-01 2025-03-31"],
      ["2025-07-01", "2026-06-30", "2024-07-01 2025-06-30", "2024-07-01 2025-06-30"],
      ["2026-11-01", "2026-11-24", "2026-10-08 2026-10-31", "2025-11-01 2025-11-24"],
      ["2026-11-24", "2026-11-24", "2026-11-23 2026-11-23", "2025-11-24 2025-11-24"],
      ["2026-11-05", "2026-11-30", "2026-10-10 2026-11-04", "2025-11-05 2025-11-30"],
      ["2024-02-01", "2024-02-29", "2024-01-01 2024-01-31", "2023-02-01 2023-02-28"],
      ["2025-02-01", "2025-02-28", "2025-01-01 2025-01-31", "2024-02-01 2024-02-29"],
      ["2024-02-29", "2024-03-10", "2024-02-18 2024-02-28", "2023-02-28 2023-03-10"],
      ["2021-01-01", "2021-12-31", "2020-01-01 2020-12-31", "2020-01-01 2020-12-31"],
    ] as const) { assert.equal(cmp(from, to, "previous"), previous, `${from}..${to}`); assert.equal(cmp(from, to, "year"), year, `${from}..${to}`); }
    for (const c of ["previous", "year"]) {
      const r = get(k, `from=2020-01-01&to=2020-01-31&compare=${c}`);
      assert.equal("prior" in r || "compare" in r, false);
    }
    assert.equal(cmp("2020-01-15", "2020-02-20", "previous"), "2020-01-01 2020-01-14");           // clamped
    assert.equal(cmp("2019-01-01", "2021-12-31", "year"), "2020-01-01 2020-12-31");
  });
  it("prior figures are the prior period's own statements", async () => {
    const { k } = await november(), r = get(k, "from=2026-12-01&to=2026-12-31&compare=previous");
    assert.deepEqual(r.compare, { from: "2026-11-01", to: "2026-11-30" }); NOVEMBER(r.prior!);
  });
  it("another business's entries never appear", async () => {
    const a = await november(), b = await kit(); setup(b, "2026-11-01", [], NOW);
    const s = cur(b, "2026-11-01", "2026-11-30"); sound(b, s);
    assert.deepEqual([s.trial.rows, s.ppe.rows, s.balance.totalAssets, s.income.revenue.total, s.ratios.currentRatio], [[], [], 0, 0, null]);
    NOVEMBER(cur(a.k, "2026-11-01", "2026-11-30"));
  });
});

describe("any ledger at all", () => {
  for (const [seed, yearEnd] of [[1, 12], [2, 6], [3, 2]] as const) it(`holds for hundreds of random entries and ranges (year end month ${yearEnd})`, async () => {
    let x = seed * 7919;
    const rnd = (n: number) => { x = (x * 1_103_515_245 + 12_345) % 2_147_483_648; return Math.floor((x / 2_147_483_648) * n); };
    const pick = <T>(a: readonly T[]): T => a[rnd(a.length)];
    const k = await kit(), FROM = "2024-03-15", DAYS = 1_000, day = () => ledger.addDays(FROM, rnd(DAYS));
    setup(k, FROM, accounts(k.biz.id).filter((a) => ["ASSET", "LIABILITY", "EQUITY"].includes(a.type) && !["3100", "2050"].includes(a.code) && rnd(2)).map((a) => ({ code: a.code, amount: rnd(1_000_000) })), NOW, yearEnd);
    for (const [code, line] of [["1230", "RECEIVABLES"], ["1240", "CURRENT_ASSETS"], ["1050", "CASH"], ["2020", "CURRENT_LIABILITIES"], ["2210", "NON_CURRENT_LIABILITIES"], ["3010", "EQUITY_CAPITAL"], ["3210", "EQUITY_DRAWINGS"], ["4120", "OTHER_INCOME"], ["5020", "COST_OF_SALES"]] as const)
      tx(() => putAccount(k.biz, code, { name: code, line }));
    const codes = accounts(k.biz.id).map((a) => a.code), hot = ["1000", "1500", "1505", "4110", "6400", "2060", "2150", "7000", "3100", "3200"];
    const SRC: Source[] = ["manual", "money", "transfer", "bill", "bill_payment", "count", "stock", "payroll", "asset", "depreciation", "disposal", "vat", "tax"];
    let live: { id: string; date: string; source: Source }[] = [];
    const add = (n: number, date: () => string) => {
      for (let i = 0; i < n; i++) {
        const lines: [string, number][] = Array.from({ length: 1 + rnd(5) }, () => [rnd(2) ? pick(codes) : pick(hot), (rnd(2) ? 1 : -1) * (1 + rnd(500_000))]);
        const off = lines.reduce((t, l) => t + l[1], 0);
        lines.push([pick(codes), off ? -off : 1]); if (!off) lines.push([pick(codes), -1]);
        live.push(raw(k, pick(SRC), date(), lines));
        if (rnd(4) === 0) { const e = pick(live); undo(k, e.id); live = live.filter((l) => l !== e); }
      }
    };
    add(300, day);
    for (let m = "2024-03"; m <= "2025-03"; m = ledger.addMonths(m, 1)) close(k, m);
    for (const e of live.filter((l) => l.date <= "2025-03-31" && ["manual", "money", "transfer", "tax"].includes(l.source))) if (rnd(2)) { undo(k, e.id); live = live.filter((l) => l !== e); }   // land today
    live = live.filter((l) => l.date > "2025-03-31");
    add(100, () => ledger.addDays("2025-04-01", rnd(600)));
    assertBalanced(k); assert.notEqual(bal(k, "1000"), 0);
    assert.ok(all("SELECT 1 FROM entries e JOIN entries o ON o.id = e.reversalOf WHERE e.businessId = ? AND e.date <> o.date", k.biz.id).length > 5);
    for (let i = 0; i < 120; i++) {
      const a = ledger.addDays(FROM, rnd(DAYS + 200) - 120), b = ledger.addDays(FROM, rnd(DAYS + 100)), [from, to] = a <= b ? [a, b] : [b, a];
      if (to < FROM) continue;
      const r = get(k, `from=${from}&to=${to}&compare=${pick(["none", "previous", "year"])}`);
      sound(k, r.current); if (r.prior) sound(k, r.prior);
      const { from: f } = r.range;
      if (f < to) {                                                        // cutting a range anywhere adds back to the whole
        const cut = ledger.addDays(f, rnd((Date.parse(to) - Date.parse(f)) / 86_400_000)), p = cur(k, f, cut), n = cur(k, ledger.addDays(cut, 1), to);
        for (const key of ["operating", "assetsBought", "assetsSold", "financing", "net"] as const) assert.equal(p.cash[key] + n.cash[key], r.current.cash[key], key);
        for (const key of ["additions", "disposals", "charge", "depRemoved"] as const) assert.equal(p.ppe.total[key] + n.ppe.total[key], r.current.ppe.total[key], key);
      }
    }
  });
});
