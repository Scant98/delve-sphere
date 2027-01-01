/* eslint-disable @typescript-eslint/no-explicit-any */
// Closing a shift: every bill and payment is counted by exactly one closing, and the waiter, the cashier and the back office see the same figures.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";
import { item, newOrder, product, tenant, uuid, type Tenant } from "./fixtures.ts";
import { MIGRATIONS } from "../src/server/schema.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant;
const ok = (r: Res, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const err = (r: Res, status: number, code: string) => { assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.error, code, JSON.stringify(r.body)); };
const view = async (token: string) => ok(await api.get("/shift", token));
const close = (token: string, body: object) => api.post("/shift", token, { id: uuid(), ...body });
const answer = (id: string, token: string, action: string, reason?: string) => api.post(`/shift/${id}`, token, { action, reason });
const bill = (by: string, n = 1) => newOrder(api, A, by, [item(A, "Plate", n)], { type: "takeaway", tableId: undefined });
const pay = async (o: any, by: string, ...pays: [string, number][]) => { let r: any; for (const [method, amount] of pays) r = ok(await api.post(`/orders/${o.id}/payments`, by, { id: uuid(), method, amount }), 201); return r; };
/** Closes whatever this cashier has, counted exactly. */
const settle = async (token: string) => { const v = await view(token); return ok(await close(token, { seen: v.byMethod, counted: { ...v.byMethod, cash: v.byMethod.cash ?? 0 } }), 201); };

before(async () => {
  srv = await startServer("a", { TRUST_PROXY: "1" }); api = client(srv);
  A = await tenant(api, "restaurant", "Alpha Grill"); B = await tenant(api, "retail", "Bravo Duka");
  await product(api, A, "Plate", 10_000); await product(api, B, "Soap", 2_000);
}, { timeout: 300_000 });
after(() => cleanup(srv));

describe("the waiter", () => {
  let id = "";
  it("must finish every table first, and only their own count", async () => {
    const mine = await newOrder(api, A, A.waiter, [item(A, "Plate", 2)]), other = await bill(A.waiter2);
    const v = await view(A.waiter); assert.deepEqual([v.kind, v.sales, v.open.map((o: any) => [o.id, o.total, typeof o.tableName])], ["waiter", 0, [[mine.id, 20_000, "string"]]]);
    err(await close(A.waiter, { seen: {} }), 409, "bills_open");
    await pay(mine, A.cashier, ["mpesa", 5_000], ["cash", 20_000]);   // 5,000 change
    err(await close(A.waiter, { seen: {} }), 409, "changed");
    id = uuid(); const seen = { mpesa: 5_000, cash: 15_000 }, c = ok(await close(A.waiter, { id, seen }), 201);
    assert.deepEqual([c.status, c.sales, c.total, c.byMethod], ["waiting", 1, 20_000, seen]);
    assert.equal(ok(await close(A.waiter, { id, seen })).id, id, "sent twice closes once"); err(await close(A.waiter2, { id, seen }), 409, "id_conflict");
    await pay(other, A.cashier, ["cash", 10_000]);
  });
  it("waits for the cashier, who sees the figures; the other staff only learn that somebody waits", async () => {
    err(await close(A.waiter, { seen: {} }), 409, "already_waiting");
    const v = await view(A.cashier); assert.deepEqual(v.waiting.map((w: any) => [w.id, w.staffName, w.total]), [[id, "waiter", 20_000]]);
    const snap = ok(await api.get("/snapshot", A.waiter2)); assert.deepEqual(snap.waiting, [{ id, staffId: A.ids.waiter }]);
    const ev = ok(await api.get("/events?since=0&format=json", A.kitchen)).events.filter((e: any) => e.entity === "shift");
    assert.deepEqual(ev.map((e: any) => e.data), [{ id, staffId: A.ids.waiter }]);
    for (const t of [A.waiter, A.waiter2, A.kitchen]) err(await answer(id, t, "confirm"), 403, "forbidden");
    err(await api.get("/shift", A.kitchen), 403, "forbidden"); err(await answer(id, B.cashier, "confirm"), 404, "not_found");
  });
  it("can be sent back with a reason, and then the same bills are closed again", async () => {
    const r = ok(await answer(id, A.cashier, "return", "One bill is missing")); assert.deepEqual([r.status, r.reply, r.byName], ["returned", "One bill is missing", "cashier"]);
    const v = await view(A.waiter); assert.deepEqual([v.sales, v.total, v.last.status, v.last.reply], [1, 20_000, "returned", "One bill is missing"]);
    err(await answer(id, A.cashier, "confirm"), 409, "already_answered");
    const c = ok(await close(A.waiter, { seen: v.byMethod }), 201); assert.equal(ok(await answer(c.id, A.cashier, "confirm")).status, "confirmed"); ok(await answer(c.id, A.cashier, "confirm"));
    const z = await view(A.waiter); assert.deepEqual([z.sales, z.total, z.last.status], [0, 0, "confirmed"]); err(await close(A.waiter, { seen: {} }), 409, "nothing_to_close");
    assert.deepEqual(ok(await api.get("/snapshot", A.waiter)).waiting, []);
  });
});

describe("the cashier", () => {
  it("cannot leave while a waiter waits, counts every method, and sees what is missing", async () => {
    await pay(await bill(A.waiter), A.cashier, ["cash", 10_000]);
    const w = ok(await close(A.waiter, { seen: { cash: 10_000 } }), 201), v = await view(A.cashier);
    assert.deepEqual(v.byMethod, { mpesa: 5_000, cash: 35_000 }); assert.equal(v.sales, 3);
    const body = { seen: v.byMethod, float: 20_000, counted: { cash: 54_000, mpesa: 5_000 }, left: 30_000, note: "Paid the gas" };
    err(await close(A.cashier, body), 409, "waiters_waiting"); ok(await answer(w.id, A.cashier, "confirm"));
    for (const bad of [{ counted: { cash: 54_000 } }, { counted: { mpesa: 5_000 } }, { counted: { cash: 1, mpesa: 1, card: 5 } }, { left: 54_001 }]) err(await close(A.cashier, { ...body, ...bad }), 422, "invalid");
    const late = await bill(A.waiter); await pay(late, A.cashier, ["cash", 4_000]);
    err(await close(A.cashier, body), 409, "changed");
    const c = ok(await close(A.cashier, { ...body, seen: { mpesa: 5_000, cash: 39_000 } }), 201);
    assert.deepEqual([c.status, c.total, c.sales, c.difference, c.off, c.left, c.note], ["closed", 44_000, 3, -5_000, { cash: -5_000 }, 30_000, "Paid the gas"]);
    await pay(late, A.cashier, ["cash", 10_000]);   // the rest, with 4,000 change, belongs to the next shift
    const z = await view(A.cashier); assert.deepEqual([z.byMethod, z.sales, z.float, z.last.id], [{ cash: 6_000 }, 1, 30_000, c.id]);
  });
  it("each person who takes money closes their own", async () => {
    await pay(await bill(A.manager), A.manager, ["card", 10_000]);
    const m = await view(A.manager); assert.deepEqual([m.kind, m.byMethod, m.float], ["cashier", { card: 10_000 }, 30_000]);
    await settle(A.cashier); assert.deepEqual((await view(A.manager)).byMethod, { card: 10_000 });
    const c = ok(await close(A.manager, { seen: m.byMethod, counted: { card: 9_000, cash: 1_000 } }), 201); assert.deepEqual([c.difference, c.off], [0, { card: -1_000, cash: 1_000 }], "two mistakes never hide each other");
    for (const t of [A.cashier, A.manager]) assert.equal((await view(t)).total, 0);
  });
  it("the owner's correction of a counted bill does not put its money into the next shift", async () => {
    const o = await pay(await bill(A.waiter), A.cashier, ["cash", 10_000]); await settle(A.cashier);
    const key = ok(await api.post("/corrections/unlock", A.owner, { pin: "123456" })).key;
    const put = (payments: object[], x: any) => api.call("PUT", `/corrections/orders/${o.id}/payments`, { token: A.owner, headers: { "x-delve-unlock": key }, body: { id: uuid(), reason: "Wrong", seen: x.updatedAt, payments } });
    const two = ok(await put([{ id: o.payments[0].id, method: "cash", amount: 4_000 }, { method: "card", amount: 6_000 }], o)); assert.equal((await view(A.cashier)).total, 0);
    ok(await put([{ method: "mpesa", amount: 10_000 }], two)); assert.equal((await view(A.cashier)).total, 0);
  });
  it("two taps at once close once", async () => {
    await pay(await bill(A.waiter), A.cashier, ["cash", 10_000]);
    const r = await Promise.all([1, 2].map(() => close(A.cashier, { seen: { cash: 10_000 }, counted: { cash: 10_000 } })));
    assert.deepEqual(r.map((x) => x.status).sort(), [201, 409]);
  });
  it("works in a shop without waiters", async () => {
    const o = await newOrder(api, B, B.cashier, [item(B, "Soap")], { type: "counter", tableId: undefined }); await pay(o, B.cashier, ["cash", 5_000]);
    const c = await settle(B.cashier); assert.deepEqual([c.total, c.difference], [2_000, 0]);
  });
});

describe("reports", () => {
  const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  it("the cashier's day is the back office's day, with typed lines in it", async () => {
    const o = ok(await api.post("/orders", A.cashier, { id: uuid(), type: "counter", items: [{ id: uuid(), qty: 1, custom: { name: "Birthday cake", price: 45_000 } }] }), 201); await pay(o, A.cashier, ["cash", 45_000]);
    const gone = await bill(A.waiter); ok(await api.post(`/orders/${gone.id}/void`, A.manager, { reason: "x" }));
    const r = ok(await api.get("/reports/till", A.cashier)), s = ok(await api.get(`/reports/summary?from=${today()}`, A.owner));
    for (const k of ["orders", "gross", "vat", "discounts", "byMethod", "byStaff", "unfinished"]) assert.deepEqual(r[k], s[k], k);
    assert.equal(r.day, today()); assert.deepEqual(r.cancelled, { orders: 1, total: 10_000 }); assert.ok(r.topProducts.some((p: any) => p.name === "Birthday cake" && p.amount === 45_000));
    assert.ok(r.closes.length >= 5 && r.closes.every((c: any) => c.status !== "returned"));
    assert.deepEqual(ok(await api.get(`/shift/closes?from=${today()}`, A.owner)), r.closes);
  });
  it("is not for waiters, the kitchen or days to come", async () => {
    for (const t of [A.waiter, A.kitchen]) err(await api.get("/reports/till", t), 403, "forbidden");
    for (const t of [A.waiter, A.cashier]) err(await api.get("/shift/closes", t), 403, "forbidden");
    for (const d of ["2999-01-01", "yesterday"]) err(await api.get(`/reports/till?day=${d}`, A.cashier), 422, "invalid");
    assert.equal(ok(await api.get("/reports/till?day=2026-01-01", A.cashier)).orders, 0);
  });
});

it("the update leaves earlier days out of the first closing, and keeps today's", () => {
  const db = new DatabaseSync(":memory:"), now = Date.now(), add = (sql: string, ...p: any[]) => db.prepare(sql).run(...p);
  for (const sql of MIGRATIONS.slice(0, 10)) db.exec(sql);
  add("INSERT INTO businesses (id, code, name, vertical, createdAt) VALUES ('b','C','N','restaurant',0)"); add("INSERT INTO staff (id, businessId, name, username, role, pinHash, createdAt) VALUES ('s','b','S','s','cashier','x',0)");
  for (const [id, at, status] of [["old", now - 86_400_000, "paid"], ["new", now, "paid"], ["open", now - 86_400_000, "open"]] as const) {
    add("INSERT INTO orders (id, businessId, number, type, staffId, status, total, paid, createdAt, updatedAt, closedAt) VALUES (?,'b',?,'counter','s',?,5,5,?,?,?)", id, id.length * 10 + id.charCodeAt(0), status, at, at, status === "open" ? null : at);
    add("INSERT INTO payments (id, orderId, businessId, method, amount, staffId, createdAt) VALUES (?,?,'b','cash',5,'s',?)", `p-${id}`, id, at);
  }
  db.exec(MIGRATIONS[10]);
  const left = (t: string) => db.prepare(`SELECT id FROM ${t} WHERE closeId IS NULL ORDER BY id`).all().map((r) => r.id);
  assert.deepEqual([left("orders"), left("payments")], [["new", "open"], ["p-new"]]);
});
