/* eslint-disable @typescript-eslint/no-explicit-any */
// Sales correction over HTTP: who gets in, and that the report, the books and the other devices follow the corrected bill.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";
import { item, newOrder, product, tenant, uuid, type Tenant } from "./fixtures.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant, key = "", crdb = "", selcom = "";
const ok = (r: Res, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const err = (r: Res, status: number, code: string) => { assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.error, code, JSON.stringify(r.body)); };
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const call = (method: string, p: string, token: string | undefined, body?: unknown, k: string | null = key) => api.call(method, `/corrections${p}`, { token, ...(body === undefined ? {} : { body }), headers: k ? { "x-delve-unlock": k } : {} });
const report = async () => (await api.get(`/reports/summary?from=${today()}`, A.owner)).body;
const paid = async (...pays: [string, number][]) => {
  const o = await newOrder(api, A, A.waiter, [item(A, "Plate")], { type: "takeaway", tableId: undefined }); let r: any = o;
  for (const [method, amount] of pays) r = ok(await api.post(`/orders/${o.id}/payments`, A.cashier, { id: uuid(), method, amount }), 201);
  assert.equal(r.status, "paid"); return r;
};
const fix = (o: any, payments: unknown[], more: object = {}) => call("PUT", `/orders/${o.id}/payments`, A.owner, { id: uuid(), reason: "Entered wrong", seen: o.updatedAt, payments, ...more });
const cancel = (o: any, more: object = {}) => call("POST", `/orders/${o.id}/cancel`, A.owner, { id: uuid(), reason: "Test bill", seen: o.updatedAt, ...more });

before(async () => {
  srv = await startServer("a", { TRUST_PROXY: "1" }); api = client(srv);
  A = await tenant(api, "restaurant", "Alpha Grill"); B = await tenant(api, "retail", "Bravo Duka");
  await product(api, A, "Plate", 10_000);
  for (const name of ["CRDB", "SELCOM"]) { const id = uuid(); ok(await api.put(`/business/payment-methods/${id}`, A.owner, { name, needsRef: false }), 201); if (name === "CRDB") crdb = id; else selcom = id; }
  ok(await api.post("/books/setup", A.owner, { from: today() }), 200);
}, { timeout: 300_000 });
after(() => cleanup(srv));

describe("the door", () => {
  it("is the owner's, and only after the PIN", async () => {
    const o = await paid(["cash", 10_000]), body = { id: uuid(), reason: "x", seen: o.updatedAt };
    const all: [string, string, unknown?][] = [["GET", ""], ["PUT", `/orders/${o.id}/payments`, { ...body, payments: [{ method: "cash", amount: 10_000 }] }], ["POST", `/orders/${o.id}/cancel`, body]];
    for (const [m, p, b] of [...all, ["POST", "/unlock", { pin: "654321" }] as [string, string, unknown]]) {
      err(await call(m, p, undefined, b), 401, "unauthorized");
      for (const t of [A.manager, A.cashier, A.waiter]) err(await call(m, p, t, b), 403, "forbidden");
    }
    for (const [m, p, b] of all) { err(await call(m, p, A.owner, b, null), 403, "locked"); err(await call(m, p, A.owner, b, "guess"), 403, "locked"); }
    err(await call("POST", "/unlock", A.owner, { pin: "654321" }), 403, "wrong_pin");
    key = ok(await call("POST", "/unlock", A.owner, { pin: "123456" })).key;
    ok(await call("GET", "", A.owner));
  });
  it("the key works only for the sign-in that gave the PIN, and never in another business", async () => {
    const second = ok(await api.login(A.code, "boss", "123456")).token;
    err(await call("GET", "", second), 403, "locked");
    err(await call("GET", "", B.owner), 403, "locked");
    const kb = ok(await call("POST", "/unlock", B.owner, { pin: "123456" })).key, o = await paid(["cash", 10_000]);
    err(await call("POST", `/orders/${o.id}/cancel`, B.owner, { id: uuid(), reason: "x", seen: o.updatedAt }, kb), 404, "not_found");
  });
  it("wrong PINs only take longer; the right one works at once", async () => {
    for (let i = 0; i < 6; i++) err(await call("POST", "/unlock", B.owner, { pin: "000000" }), 403, "wrong_pin");
    const t0 = Date.now(); ok(await call("POST", "/unlock", B.owner, { pin: "123456" })); assert.ok(Date.now() - t0 < 1500);
  });
});

describe("correcting", () => {
  const books = async () => Object.fromEntries((ok(await api.get("/books", A.owner)).accounts as any[]).filter((a) => a.balance).map((a) => [a.code === "1010" ? "Cash" : a.name, a.balance]));
  it("the method: report, books, bill and the other devices all follow, and the total stays", async () => {
    const o = await paid([crdb, 10_000]), a = await report(), before = await books(), since = (await api.get("/snapshot", A.owner)).body.seq;
    const r = ok(await fix(o, [{ id: o.payments[0].id, method: "cash", amount: 10_000 }]));
    assert.deepEqual([r.status, r.paid, r.total, r.receiptNo, r.closedAt], ["paid", 10_000, 10_000, o.receiptNo, o.closedAt]);
    assert.deepEqual([r.payments.length, r.payments[0].id, r.payments[0].method, r.payments[0].createdAt], [1, o.payments[0].id, "cash", o.payments[0].createdAt]);
    const z = await report(), after = await books();
    assert.equal(z.gross, a.gross); assert.equal(z.orders, a.orders);
    assert.equal((a.byMethod[crdb] ?? 0) - (z.byMethod[crdb] ?? 0), 10_000); assert.equal(z.byMethod.cash - (a.byMethod.cash ?? 0), 10_000);
    assert.equal((before.CRDB ?? 0) - (after.CRDB ?? 0), 10_000); assert.equal(after.Cash - (before.Cash ?? 0), 10_000);
    const ev = (await api.get(`/events?since=${since}&format=json`, A.waiter)).body.events.filter((e: any) => e.id === o.id);
    assert.deepEqual(ev.map((e: any) => [e.action, e.data.payments[0].method]), [["payment", "cash"]]);
  });
  it("one payment into two, and back into one", async () => {
    const o = await paid(["cash", 10_000]), a = await report();
    const two = ok(await fix(o, [{ id: o.payments[0].id, method: "cash", amount: 4_000 }, { method: selcom, amount: 6_000, reference: "TX9" }]));
    assert.deepEqual(two.payments.map((p: any) => [p.method, p.amount, p.reference]), [["cash", 4_000, undefined], [selcom, 6_000, "TX9"]]);
    const z = await report(); assert.equal(z.gross, a.gross); assert.equal(z.byMethod[selcom] - (a.byMethod[selcom] ?? 0), 6_000);
    const one = ok(await fix(two, [{ id: two.payments[1].id, method: selcom, amount: 10_000 }])); assert.equal(one.payments.length, 1);
    assert.equal(Object.values((await report()).byMethod as Record<string, number>).reduce((x, y) => x + y, 0), z.gross);
  });
  it("cash that gave change becomes exactly the bill, and the log keeps the change", async () => {
    const o = await paid(["cash", 20_000]), a = await report();
    const r = ok(await fix(o, [{ id: o.payments[0].id, method: crdb, amount: 10_000 }])); assert.equal(r.paid, 10_000);
    const z = await report(); assert.equal(a.byMethod.cash - (z.byMethod.cash ?? 0), 10_000); assert.equal(z.gross, a.gross);
    const c = ok(await call("GET", "", A.owner)).log[0]; assert.deepEqual([c.change, c.before[0].amount, c.after[0].amount, c.number], [10_000, 20_000, 10_000, o.number]);
  });
  it("refuses what does not add up, what is not on the bill, and a bill that changed meanwhile", async () => {
    const o = await paid([crdb, 10_000]), other = await paid(["cash", 10_000]), p = { id: o.payments[0].id, method: "cash", amount: 10_000 }, a = await report();
    err(await fix(o, [{ ...p, amount: 9_000 }]), 422, "invalid"); err(await fix(o, [{ ...p, amount: 11_000 }]), 422, "invalid"); err(await fix(o, []), 400, "invalid");
    err(await fix(o, [{ ...p, method: "gold" }]), 422, "invalid"); err(await fix(o, [{ ...p, method: uuid() }]), 422, "invalid");
    err(await fix(o, [{ ...p, id: other.payments[0].id }]), 422, "invalid"); err(await fix(o, [{ ...p, amount: 5_000 }, { ...p, amount: 5_000 }]), 422, "invalid");
    err(await fix(o, [p], { reason: " " }), 400, "invalid"); err(await fix(o, [p], { seen: o.updatedAt - 1 }), 409, "changed");
    const open = await newOrder(api, A, A.waiter, [item(A, "Plate")], { type: "takeaway", tableId: undefined }); err(await fix(open, [p]), 409, "not_paid"); err(await cancel(open), 409, "not_paid");
    ok(await fix(o, [p])); err(await fix(o, [{ ...p, method: selcom }]), 409, "changed");
    const z = await report(); assert.equal(z.gross, a.gross); assert.equal(a.byMethod[crdb] - (z.byMethod[crdb] ?? 0), 10_000);
  });
  it("the same correction sent twice corrects once", async () => {
    const o = await paid([crdb, 10_000]), id = uuid(), n = ok(await call("GET", "", A.owner)).log.length, pays = [{ id: o.payments[0].id, method: "cash", amount: 4_000 }, { method: selcom, amount: 6_000 }];
    const [x, y] = [ok(await fix(o, pays, { id })), ok(await fix(o, pays, { id }))]; assert.deepEqual(x, y);
    assert.equal(ok(await call("GET", "", A.owner)).log.length, n + 1);
    err(await fix(await paid(["cash", 10_000]), pays, { id }), 409, "id_conflict");
    err(await cancel(o, { id }), 409, "id_conflict"); err(await fix(o, [pays[0], { ...pays[1], method: crdb }], { id }), 409, "id_conflict");
  });
  it("a payment whose answer got lost is sent again after the correction: it is accepted, and nothing is added", async () => {
    const pay = (o: any, p: any) => api.post(`/orders/${o.id}/payments`, A.cashier, { id: p.id, method: p.method, amount: p.amount });
    const o = await paid(["cash", 4_000], [crdb, 6_000]), r = ok(await fix(o, [{ id: o.payments[0].id, method: "cash", amount: 10_000 }]));
    assert.deepEqual(ok(await pay(o, o.payments[1])), r); assert.deepEqual(ok(await pay(o, o.payments[0])), r);
    const v = ok(await cancel(r)); assert.deepEqual(ok(await pay(o, o.payments[0])), v);
    err(await pay(o, { id: uuid(), method: "cash", amount: 1 }), 409, "order_closed");
  });
  it("a sale that never happened: off the report and the books, kept as void, and in the log", async () => {
    const start = await report(), books0 = await books(), o = await paid(["cash", 5_000], [crdb, 5_000]);
    const v = ok(await cancel(o)); assert.deepEqual([v.status, v.payments.length, v.paid, v.receiptNo, v.voidReason, v.closedAt], ["void", 0, 0, o.receiptNo, "Test bill", o.closedAt]);
    assert.equal(v.updatedAt, o.updatedAt + 1, "newer than the paid bill, but the kitchen printer is not told to stop cooking");
    const z = await report(); assert.deepEqual([z.gross, z.orders, z.byMethod, z.vat], [start.gross, start.orders, start.byMethod, start.vat]); assert.deepEqual(await books(), books0);
    const d = ok(await call("GET", "", A.owner)); assert.ok(!d.orders.some((x: any) => x.id === o.id)); assert.deepEqual(d.byMethod, z.byMethod); assert.equal(d.gross, z.gross);
    assert.deepEqual([d.log[0].kind, d.log[0].staffName, d.log[0].reason, d.log[0].before.length, d.log[0].after.length], ["cancel", "Boss", "Test bill", 2, 0]);
    err(await cancel(o), 409, "not_paid");
    ok(await api.get("/books/close", A.owner));
  });
});
