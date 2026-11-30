/* eslint-disable @typescript-eslint/no-explicit-any */
// Books over HTTP against the real app: roles, tenancy, no leakage into events, and one business run end to end.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";
import { item, newOrder, tenant, uuid, type Tenant } from "./fixtures.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant;
const ok = (r: Res, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const err = (r: Res, status: number, code: string) => { assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.error, code, JSON.stringify(r.body)); };
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const month = () => today().slice(0, 7);

before(async () => {
  srv = await startServer("a", { TRUST_PROXY: "1" });
  api = client(srv);
  A = await tenant(api, "restaurant", "Alpha Grill");
  B = await tenant(api, "retail", "Bravo Duka");
}, { timeout: 300_000 });
after(() => cleanup(srv));

const READS = ["", "/entries", "/ledger/1010", "/statements", "/money", "/suppliers", "/stock", "/people", "/payroll", "/assets", "/tax", "/close"];
const WRITES: [string, string][] = [
  ["POST", "/setup"], ["PATCH", ""], ["PUT", "/accounts/6199"], ["POST", "/entries"], ["POST", `/entries/${uuid()}/reverse`], ["POST", "/money"], ["POST", "/counts"],
  ["PUT", `/suppliers/${uuid()}`], ["POST", "/bills"], ["POST", `/bills/${uuid()}/payments`], ["DELETE", `/bills/${uuid()}`], ["PUT", `/stock/${uuid()}`], ["POST", "/stock/moves"], ["DELETE", `/stock/moves/${uuid()}`], ["DELETE", `/stock/count/${uuid()}`], ["POST", "/stock/count"],
  ["PUT", `/people/${uuid()}`], ["PUT", `/absences/${uuid()}`], ["DELETE", `/absences/${uuid()}`], ["POST", "/payroll"], ["POST", "/assets"], ["POST", `/assets/${uuid()}/dispose`], ["DELETE", `/assets/${uuid()}`],
  ["POST", "/depreciation"], ["POST", "/vat"], ["POST", "/income-tax"], ["POST", "/close"], ["POST", "/reopen"],
];
const call = (method: string, p: string, token?: string, body: unknown = {}) => api.call(method, `/books${p}`, { token, ...(method === "GET" ? {} : { body }) });

describe("access", () => {
  it("every books route is 401 without a session and 403 for floor roles", async () => {
    for (const [m, p] of [...READS.map((r) => ["GET", r] as [string, string]), ...WRITES]) {
      err(await call(m, p), 401, "unauthorized");
      for (const t of [A.cashier, A.waiter, A.kitchen]) err(await call(m, p, t), 403, "forbidden");
    }
  });
  it("set-up, settings, close and reopen are the owner's", async () => {
    for (const [m, p] of [["POST", "/setup"], ["PATCH", ""], ["POST", "/close"], ["POST", "/reopen"]]) err(await call(m, p, A.manager), 403, "forbidden");
  });
  it("before set-up: reads that need the books answer 409, GET /books offers the default chart", async () => {
    const b = ok(await call("GET", "", A.manager));
    assert.equal(b.from, null); assert.ok(b.accounts.length > 60);
    err(await call("GET", "/statements", A.manager), 409, "books_not_set_up");
    err(await call("POST", "/money", A.manager, { id: uuid(), kind: "out", date: today(), account: "1010", code: "6100", amount: 1, memo: "x" }), 409, "books_not_set_up");
  });
  it("garbage bodies and queries are 4xx, never 500", async () => {
    ok(await call("POST", "/setup", B.owner, { from: `${month()}-01` }));
    for (const [m, p] of WRITES) for (const body of [{}, { id: "x" }, { id: uuid(), amount: -1, date: "2026-02-30", month: "2026-13", lines: "no" }, []]) {
      const r = await call(m, p, B.owner, body);
      assert.ok(r.status >= 200 && r.status < 500, `${m} ${p} -> ${r.status} ${JSON.stringify(r.body)}`);
    }
    for (const p of ["/statements?from=x", "/statements?from=2026-13-01&to=2026-01-01", "/entries?source=zzz", "/entries?limit=abc&offset=-5", "/ledger/zz", "/payroll?month=1", "/assets?month=x", "/tax?month=x", "/close?month=x", "/stock?asOf=x", "/statements?compare=zzz"]) {
      const r = await call("GET", p, B.owner);
      assert.ok(r.status < 500, `${p} -> ${r.status}`);
    }
  });
});

describe("one business, end to end", () => {
  it("sells, buys, pays, counts, reports — every statement ties up", async () => {
    const from = `${month()}-01`, d = today();
    ok(await call("POST", "/setup", A.owner, { from, balances: [{ code: "1000", amount: 5_000_000 }, { code: "1010", amount: 100_000 }, { code: "3000", amount: 5_000_000 }] }));
    const pay = async (method: string, n: number) => {
      const o = await newOrder(api, A, A.waiter, [item(A, "Chips Kuku", n)]);
      ok(await api.post(`/orders/${o.id}/payments`, A.cashier, { id: uuid(), method, amount: o.total }), 201);
      return o.total as number;
    };
    const totals = (await Promise.all([pay("cash", 2), pay("mpesa", 1), pay("card", 3), pay("cash", 1), pay("cash", 4)]));   // concurrent payments
    const gross = totals.reduce((a, b) => a + b, 0);
    const rep = ok(await api.get(`/reports/summary?from=${d}&to=${d}`, A.manager));
    assert.equal(rep.gross, gross);

    const sup = uuid(), bill = uuid(), it1 = uuid(), emp = uuid();
    ok(await call("PUT", `/suppliers/${sup}`, A.manager, { name: "Kariakoo Foods" }), 201);
    ok(await call("PUT", `/stock/${it1}`, A.manager, { name: "Chicken", unit: "kg" }), 201);
    const billBody = { id: bill, supplierId: sup, number: "INV-1", date: d, amount: 118_000, code: "5000", vat: true, stock: [{ itemId: it1, qty: 10_000, amount: 118_000 }] };
    ok(await call("POST", "/bills", A.manager, billBody), 201); ok(await call("POST", "/bills", A.manager, billBody));   // replay
    ok(await call("POST", `/bills/${bill}/payments`, A.manager, { id: uuid(), date: d, account: "1000", amount: 18_000 }), 201);
    err(await call("POST", `/bills/${bill}/payments`, A.manager, { id: uuid(), date: d, account: "1000", amount: 100_001 }), 409, "overpay");
    const rent = uuid();
    ok(await call("POST", "/money", A.manager, { id: rent, kind: "out", date: d, account: "1000", code: "6100", amount: 400_000, memo: "Rent" }), 201);
    ok(await call("POST", "/money", A.manager, { id: uuid(), kind: "transfer", date: d, account: "1010", code: "1000", amount: 50_000, memo: "Banking", fee: 0 }), 201);
    ok(await call("POST", "/money", A.manager, { id: uuid(), kind: "out", date: d, account: "1010", code: "3200", amount: 10_000, memo: "Owner" }), 201);
    ok(await call("POST", "/assets", A.manager, { id: uuid(), name: "Fridge", code: "1520", cost: 1_200_000, residual: 0, boughtOn: d, months: 60, account: "1000" }), 201);
    ok(await call("POST", "/depreciation", A.manager, { id: uuid(), month: month() }), 201);
    ok(await call("PUT", `/people/${emp}`, A.manager, { name: "Juma", salary: 500_000, paye: true, nssf: true, startedOn: from }), 201);
    ok(await call("POST", "/payroll", A.manager, { id: uuid(), month: month(), account: "1000" }), 201);
    ok(await call("POST", "/stock/count", A.manager, { id: uuid(), date: d, items: [{ itemId: it1, qty: 4_000 }] }), 201);
    const till = ok(await call("GET", "/ledger/1010", A.manager)).closing as number;
    ok(await call("POST", "/counts", A.manager, { id: uuid(), account: "1010", date: d, counted: till - 500 }), 201);

    const s = ok(await call("GET", `/statements?from=${from}&to=${d}&compare=previous`, A.manager)).current;
    assert.equal(s.income.revenue.total, rep.net);
    assert.equal(s.income.costOfSales.total, 100_000 - 40_000);                         // 10 kg at 10,000; 4 kg left
    const staff = s.income.expenses.find((g: any) => g.line === "STAFF_COSTS").total;
    assert.equal(staff, 500_000 + 50_000 + 2_500);                                      // wages + NSSF + WCF (no SDL under 10)
    assert.equal(s.income.expenses.find((g: any) => g.line === "DEPRECIATION").total, 20_000);
    assert.equal(s.income.expenses.find((g: any) => g.line === "ADMIN_EXPENSES").total, 400_500);
    assert.equal(s.income.netProfit, rep.net - 60_000 - 552_500 - 20_000 - 400_500);
    assert.equal(s.balance.difference, 0); assert.equal(s.cash.difference, 0); assert.equal(s.equity.difference, 0); assert.equal(s.trial.debit, s.trial.credit);
    assert.equal(s.balance.totalEquity, s.equity.closing); assert.equal(s.cash.closing, s.balance.currentAssets.find((g: any) => g.line === "CASH").total);
    assert.equal(s.cash.assetsBought, -1_200_000);

    const rev = uuid();
    ok(await call("POST", `/entries/${rent}/reverse`, A.manager, { id: rev, reason: "wrong month" }), 201);
    err(await call("POST", `/entries/${rent}/reverse`, A.manager, { id: uuid(), reason: "again" }), 409, "not_reversible");
    assert.equal(ok(await call("GET", `/statements?from=${from}&to=${d}`, A.manager)).current.income.netProfit, s.income.netProfit + 400_000);
    err(await call("POST", "/close", A.owner, { month: month() }), 409, "checks_failed");
    const close = ok(await call("GET", "/close", A.manager));
    assert.equal(close.checks.find((c: any) => c.key === "ended").status, "fail");
    for (const key of ["balanced", "sales", "stock", "depreciation", "payroll"]) assert.equal(close.checks.find((c: any) => c.key === key).status, "pass", key);
  });

  it("another business can read or touch none of it", async () => {
    const ours = ok(await call("GET", "/entries?limit=200", A.owner)).entries as any[];
    const e = ours.find((x) => x.source === "bill")!;
    err(await call("GET", `/entries/${e.id}`, B.owner), 404, "not_found");
    err(await call("POST", `/entries/${e.id}/reverse`, B.owner, { id: uuid(), reason: "x" }), 404, "not_found");
    const v = ok(await call("GET", "/suppliers", A.owner)), st = ok(await call("GET", "/stock", A.owner)), pe = ok(await call("GET", "/people", A.owner)), as = ok(await call("GET", "/assets", A.owner));
    err(await call("PUT", `/suppliers/${v.suppliers[0].id}`, B.owner, { name: "Mine" }), 409, "id_conflict");
    err(await call("POST", `/bills/${v.bills[0].id}/payments`, B.owner, { id: uuid(), date: today(), account: "1010", amount: 1 }), 404, "not_found");
    err(await call("PUT", `/stock/${st.items[0].id}`, B.owner, { name: "Mine", unit: "kg" }), 409, "id_conflict");
    err(await call("PUT", `/people/${pe.employees[0].id}`, B.owner, { name: "Mine", salary: 1, paye: true, nssf: true, startedOn: today() }), 409, "id_conflict");
    err(await call("POST", `/assets/${as.assets[0].id}/dispose`, B.owner, { id: uuid(), date: today(), proceeds: 0 }), 404, "not_found");
    for (const p of READS.slice(1)) assert.doesNotMatch(JSON.stringify(ok(await call("GET", p, B.owner))), /Kariakoo|Chicken|Juma|Fridge/, p);
  });

  it("nothing from the books reaches the change stream or the snapshot", async () => {
    const ev = ok(await api.get("/events?since=0&format=json", A.waiter));
    for (const e of ev.events) assert.ok(["order", "product", "category", "table", "staff", "business"].includes(e.entity), e.entity);
    assert.doesNotMatch(JSON.stringify([ev, ok(await api.get("/snapshot", A.owner))]), /Kariakoo|Juma|booksFrom|payrollCharges|incomeTaxPercent|entrySeq/);
  });
});
