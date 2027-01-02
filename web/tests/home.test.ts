/* eslint-disable @typescript-eslint/no-explicit-any */
// Home (SPEC §12) and the accountant role (SPEC §4) over HTTP against the real app.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";
import { item, newOrder, tenant, uuid, type Tenant } from "./fixtures.ts";

let srv: Server, api: Api, A: Tenant, acct = "", acctId = "";
const ok = (r: Res, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const no = (r: Res) => assert.equal(r.status, 403, JSON.stringify(r.body));
const DAY = 86_400_000;
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const lastMonth = () => { const [y, m] = today().split("-").map(Number); const i = y * 12 + m - 2; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`; };
const keys = (h: any) => h.attention.map((a: any) => a.key as string);
const find = (h: any, key: string) => h.attention.find((a: any) => a.key === key);

before(async () => {
  srv = await startServer("a", { TRUST_PROXY: "1" });
  api = client(srv);
  A = await tenant(api, "restaurant", "Alpha Grill");
}, { timeout: 300_000 });
after(() => cleanup(srv));

describe("accountant role", () => {
  it("only an owner creates or changes an accountant", async () => {
    acctId = uuid();
    no(await api.put(`/staff/${acctId}`, A.manager, { name: "Books Ltd", username: "books", role: "accountant", pin: "246810" }));
    ok(await api.put(`/staff/${acctId}`, A.owner, { name: "Books Ltd", username: "books", role: "accountant", pin: "246810" }), 201);
    no(await api.put(`/staff/${acctId}`, A.manager, { name: "Renamed", username: "books", role: "accountant" }));
    const l = ok(await api.login(A.code, "books", "246810"));
    acct = l.token;
    assert.equal(ok(await api.get("/me", acct)).staff.role, "accountant");
  });

  it("reads home, reports, books and the staff list; may set up and close the books", async () => {
    const h = ok(await api.get("/home", acct));
    assert.equal(h.till, undefined);
    assert.deepEqual(keys(h), ["books_setup"]);
    ok(await api.get("/reports/summary", acct));
    ok(await api.get("/books", acct));
    const snap = ok(await api.get("/snapshot", acct));
    assert.ok(snap.staff.some((s: any) => s.id === acctId && s.role === "accountant"));
    ok(await api.post("/books/setup", acct, { from: `${lastMonth()}-01` }));
    const close = await api.post("/books/close", acct, { month: today().slice(0, 7) });   // not ended yet: 409, not 403
    assert.notEqual(close.status, 403, JSON.stringify(close.body));   // allowed by role; the checks decide
  });

  it("cannot sell, change the menu, settings, webhooks or staff", async () => {
    no(await api.post("/orders", acct, { id: uuid(), type: "dine_in", tableId: A.tableId, items: [item(A, Object.keys(A.product)[0])] }));
    no(await api.put(`/products/${A.product[Object.keys(A.product)[0]].id}`, acct, { categoryId: uuid(), name: "X", price: 1000 }));
    no(await api.patch("/business", acct, { name: "Mine now" }));
    no(await api.post("/webhooks", acct, { url: "https://example.com/hook", events: ["order.paid"] }));
    no(await api.put(`/staff/${uuid()}`, acct, { name: "Pal", username: "pal", role: "cashier", pin: "135791" }));
    no(await api.put(`/staff/${acctId}`, acct, { name: "Books Ltd", username: "books", role: "owner" }));
  });
});

describe("GET /home", () => {
  it("is for the back-office only, and gives the till to owner and manager", async () => {
    no(await api.get("/home", A.cashier));
    no(await api.get("/home", A.waiter));
    assert.equal((await api.get("/home")).status, 401);
    for (const t of [A.owner, A.manager]) {
      const h = ok(await api.get("/home", t));
      assert.equal(h.today, today());
      assert.deepEqual(Object.keys(h.till).sort(), ["byMethod", "days", "gross", "lastWeekGross", "open", "orders"]);
      assert.equal(h.month.month, today().slice(0, 7));
      assert.equal(typeof h.month.profit, "number");                // books are set up
    }
  });

  it("counts today's takings, open orders and the month", async () => {
    const before = ok(await api.get("/home", A.owner));
    const name = Object.keys(A.product)[0];
    const o = await newOrder(api, A, A.cashier, [item(A, name, 2)]);
    ok(await api.post(`/orders/${o.id}/payments`, A.cashier, { id: uuid(), method: "cash", amount: o.total }), 201);
    const open = await newOrder(api, A, A.waiter, [item(A, name)]);
    const h = ok(await api.get("/home", A.owner));
    assert.equal(h.till.gross, before.till.gross + o.total);
    assert.equal(h.till.orders, before.till.orders + 1);
    assert.equal(h.till.byMethod.cash, (before.till.byMethod.cash ?? 0) + o.total);
    assert.deepEqual(h.till.open, { orders: before.till.open.orders + 1, value: before.till.open.value + open.total });
    assert.equal(h.month.gross, before.month.gross + o.total);
    assert.equal(ok(await api.get("/home", acct)).month.gross, h.month.gross);
  });

  it("lists what needs doing, worst first, each with a page that fixes it", async () => {
    const m = lastMonth();
    // A month that has ended and is not closed (the books start last month)
    let h = ok(await api.get("/home", A.owner));
    assert.ok(find(h, "month_end"), JSON.stringify(h.attention));
    assert.equal(find(h, "month_end").href, "/month-end");
    assert.ok(!keys(h).includes("books_setup"));

    // An overdue bill with VAT on it, in last month
    const sup = uuid();
    ok(await api.put(`/books/suppliers/${sup}`, A.owner, { name: "Mama Ntilie Supplies" }), 201);
    ok(await api.post("/books/bills", A.owner, { id: uuid(), supplierId: sup, number: "INV-1", date: `${m}-05`, dueDate: `${m}-10`, amount: 118_000, code: "6140", vat: true }), 201);
    // A stock item at its reorder level (nothing on hand)
    ok(await api.put(`/books/stock/${uuid()}`, A.owner, { name: "Flour", unit: "kg", reorder: 5000 }), 201);
    // Someone on the payroll for last month, linked to the cashier's login, who clocks in
    const emp = uuid();
    ok(await api.put(`/books/people/${emp}`, A.owner, { name: "Asha", salary: 400_000, paye: true, nssf: true, startedOn: `${m}-01`, staffId: A.ids.cashier }), 201);
    h = ok(await api.get("/home", A.owner));
    assert.equal(h.clocks, true);
    assert.deepEqual(h.clockedIn, []);
    ok(await api.post("/attendance/clock", A.cashier, { id: uuid(), action: "in" }), 201);
    // A bank line nobody has ticked
    ok(await api.post("/books/bank/import", A.owner, { account: "1000", lines: [{ date: today(), description: "Unknown deposit", amount: 12_345 }] }));

    h = ok(await api.get("/home", A.owner));
    const k = keys(h);
    for (const key of ["month_end", "bills_overdue", "vat", "payroll", "stock_low", "bank"]) assert.ok(k.includes(key), `${key} in ${k}`);
    assert.equal(find(h, "bills_overdue").tone, "critical");
    assert.equal(find(h, "bills_overdue").amount, 118_000);
    assert.match(find(h, "bills_overdue").detail, /Mama Ntilie Supplies/);
    assert.equal(find(h, "stock_low").href, "/stock");
    assert.match(find(h, "stock_low").detail, /Flour/);
    assert.equal(find(h, "payroll").href, "/people");
    assert.equal(find(h, "vat").href, "/tax");
    assert.equal(find(h, "bank").href, "/bank");
    const rank = { critical: 0, warn: 1, info: 2 } as Record<string, number>;
    for (let i = 1; i < h.attention.length; i++) assert.ok(rank[h.attention[i - 1].tone] <= rank[h.attention[i].tone], JSON.stringify(h.attention));
    for (const a of h.attention) { assert.ok(a.href.startsWith("/")); assert.ok(a.title && a.detail); }
    assert.deepEqual(h.clockedIn.map((c: any) => [c.employeeId, c.name]), [[emp, "Asha"]]);
    assert.ok(!k.includes("open_orders"));                            // today's open order is not left over
  });

  it("flags orders left open from an earlier day for the till roles only", async () => {
    // Orders cannot be back-dated over the API: stop the server, age the open orders by two days, start it again.
    await srv.stop();
    const db = new DatabaseSync(path.join(srv.dataDir, "customers", A.businessId + ".db"));
    db.prepare("UPDATE orders SET createdAt = createdAt - ? WHERE businessId = ? AND status IN ('open','billing')").run(2 * DAY, A.businessId);
    db.close();
    await srv.restart();
    const h = ok(await api.get("/home", A.owner));
    const o = find(h, "open_orders");
    assert.ok(o, JSON.stringify(h.attention));
    assert.equal(o.href, "/orders");
    assert.equal(o.amount, h.till.open.value);
    const a = ok(await api.get("/home", acct));
    assert.ok(!keys(a).includes("open_orders"));
    assert.ok(keys(a).includes("month_end"));
    assert.equal(a.till, undefined);
  });
});
