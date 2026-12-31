/* eslint-disable @typescript-eslint/no-explicit-any */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanup, client, startServer, type Api, type Server } from "./harness.ts";
import { item, tenant, uuid, type Tenant } from "./fixtures.ts";
import { applyOp, check, Rejected, requestOf, type Op } from "../src/lib/pos/ops.ts";
import { deliveriesOf, ridersNow, stageOf } from "../src/lib/pos/delivery.ts";
import { isShortLink, metres, placeIn } from "../src/lib/place.ts";
import { vatOf } from "../src/lib/money.ts";
import type { Business, Order } from "../src/lib/types.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant;
const salum = { id: uuid(), name: "Salum", phone: "0700 000 001" }, hassan = { id: uuid(), name: "Hassan" };
const setup = { areas: [{ name: "Masaki", fee: 5000 }, { name: "Sinza", fee: 3000 }, { name: "Next door", fee: 0 }], riders: [salum, hassan] };
const ok = (r: { status: number; body: any }, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const err = (r: { status: number; body: any }, status: number, code: string) => { assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.error, code, JSON.stringify(r.body)); };
const order = (over: object = {}, d: object = {}) => ({ id: uuid(), type: "takeaway", customerName: "Amina", items: [item(A, "Chips Kuku", 2), item(A, "Soda")], ...over, delivery: { phone: "0700 000 111", area: "Masaki", address: "Blue gate", fee: 5000, feeId: uuid(), ...d } });
const step = (id: string, body: object, who = A.cashier) => api.patch(`/orders/${id}/delivery`, who, body);
const made = async (over = {}, d = {}) => { const o = ok(await api.post("/orders", A.cashier, order(over, d)), 201); return ok(await api.post(`/orders/${o.id}/send`, A.cashier)); };
const rider = (key: string, method: string, p: string, body?: unknown) => api.call(method, `/rider${p}`, { body, headers: { "x-delve-rider": key } });
const linkOf = async (id: string) => (ok(await api.post(`/delivery/riders/${id}/link`, A.cashier), 201).path as string).split("#")[1];

before(async () => {
  srv = await startServer("a", { TRUST_PROXY: "1", GOOGLE_MAPS_KEY: "test-key" }); api = client(srv);
  A = await tenant(api, "restaurant", "Deliver A"); B = await tenant(api, "restaurant", "Deliver B");
  ok(await api.patch("/business", A.manager, { delivery: setup }));
}, { timeout: 300_000 });
after(() => cleanup(srv));

describe("set-up", () => {
  it("is for owners and managers, reaches every till, and refuses doubtful lists", async () => {
    err(await api.patch("/business", A.cashier, { delivery: setup }), 403, "forbidden");
    assert.deepEqual(ok(await api.get("/snapshot", A.cashier)).business.delivery, setup);
    assert.equal(ok(await api.get("/snapshot", B.cashier)).business.delivery, undefined);
    err(await api.patch("/business", A.manager, { delivery: { ...setup, areas: [] } }), 400, "invalid");
    err(await api.patch("/business", A.manager, { delivery: { ...setup, areas: [{ name: "Masaki", fee: 1 }, { name: "masaki", fee: 2 }] } }), 400, "invalid");
    ok(await api.patch("/business", A.manager, { phone: "0700" }));
    assert.deepEqual(ok(await api.get("/snapshot", A.cashier)).business.delivery, setup);   // another setting leaves it alone
  });
});

describe("orders", () => {
  it("the fee is a line: total, VAT, receipt and reports agree", async () => {
    const o = await made(), food = A.product["Chips Kuku"].price * 2 + A.product.Soda.price;
    assert.equal(o.total, food + 5000); assert.equal(o.vat, vatOf(food + 5000, 18)); assert.equal(o.type, "takeaway");
    const fee = o.items.at(-1); assert.deepEqual([fee.name, fee.unitPrice, fee.status], ["Delivery: Masaki", 5000, "served"]);
    assert.deepEqual(o.delivery, { phone: "0700 000 111", area: "Masaki", address: "Blue gate" });
    const paid = ok(await api.post(`/orders/${o.id}/payments`, A.cashier, { id: uuid(), method: "cash", amount: o.total }), 201);
    assert.equal(paid.status, "paid");
    assert.equal(ok(await api.get(`/orders/${o.id}/receipt`, A.cashier)).lines.at(-1).lineTotal, 5000);
    const r = ok(await api.get("/reports/summary", A.owner)); assert.equal(r.gross, o.total); assert.ok(!r.topProducts.some((p: any) => /Delivery/.test(p.name)));
    assert.ok(!ok(await api.get("/snapshot", A.cashier)).products.some((p: any) => /Delivery/.test(p.name)));
  });
  it("a free area has no fee line, and a repeat changes nothing", async () => {
    const b = order({}, { area: "Next door", fee: 0 }), o = ok(await api.post("/orders", A.cashier, b), 201);
    assert.equal(o.items.length, 2); assert.equal(ok(await api.post("/orders", A.cashier, b)).number, o.number);
  });
  it("refuses a wrong fee, a missing name, another type, no food, and the wrong people", async () => {
    err(await api.post("/orders", A.cashier, order({}, { fee: 1 })), 409, "price_changed");
    err(await api.post("/orders", A.cashier, order({}, { area: "Moon" })), 409, "price_changed");
    err(await api.post("/orders", A.cashier, order({ customerName: undefined })), 422, "invalid");
    err(await api.post("/orders", A.cashier, order({ type: "counter" })), 422, "invalid");
    err(await api.post("/orders", A.cashier, order({ items: [] })), 409, "empty_order");
    err(await api.post("/orders", A.waiter, order()), 403, "forbidden");
    err(await api.post("/orders", B.cashier, { ...order(), items: [{ id: uuid(), productId: B.product.Soda.id, qty: 1 }] }), 409, "price_changed");
  });
  it("goes out, comes back, goes again and arrives; the unpaid money stays open", async () => {
    const o = await made();
    err(await step(o.id, { step: "done" }), 409, "invalid_transition"); err(await step(o.id, { step: "out" }), 422, "invalid");
    err(await step(o.id, { step: "out", riderId: uuid() }), 422, "invalid"); err(await step(o.id, { step: "out", riderId: salum.id }, A.waiter), 403, "forbidden"); err(await step(o.id, {}), 400, "invalid");
    const out = ok(await step(o.id, { step: "out", riderId: salum.id }));
    assert.equal(out.delivery.riderName, "Salum"); assert.ok(out.items.every((i: any) => i.status === "served")); assert.equal(stageOf(out), "out");
    const again = ok(await step(o.id, { step: "out", riderId: salum.id })); assert.equal(again.delivery.outAt, out.delivery.outAt); assert.equal(again.updatedAt, out.updatedAt);
    assert.equal(stageOf(ok(await step(o.id, { step: "waiting" }))), "ready");
    ok(await step(o.id, { step: "out", riderId: hassan.id })); const done = ok(await step(o.id, { step: "done" }));
    assert.equal(done.status, "open"); assert.equal(stageOf(done), "done");
    const now = ridersNow(setup.riders, [done]); assert.deepEqual(now.map((r) => [r.name, r.owes, r.out.length]), [["Salum", 0, 0], ["Hassan", done.total, 0]]);
    assert.equal(ridersNow([salum], [done]).find((r) => r.gone)!.owes, done.total);   // taken off the list, still owes
    ok(await api.post(`/orders/${o.id}/payments`, A.cashier, { id: uuid(), method: "cash", amount: done.total }), 201);
    assert.equal(ridersNow(setup.riders, [ok(await api.get(`/orders/${o.id}`, A.cashier))])[1].owes, 0);
  });
  it("can still go out after it was paid, but not when void, unsent, or no delivery at all", async () => {
    const o = await made(); ok(await api.post(`/orders/${o.id}/payments`, A.cashier, { id: uuid(), method: "mpesa", amount: o.total, reference: "X" }), 201);
    assert.equal(ok(await step(o.id, { step: "out", riderId: salum.id })).status, "paid"); ok(await step(o.id, { step: "done" }));
    const v = await made(); ok(await api.post(`/orders/${v.id}/void`, A.manager, { reason: "x" })); err(await step(v.id, { phone: "1" }), 409, "order_closed");
    const u = ok(await api.post("/orders", A.cashier, order()), 201); err(await step(u.id, { step: "out", riderId: salum.id }), 409, "unsent_items");
    const n = ok(await api.post("/orders", A.cashier, { id: uuid(), type: "takeaway", items: [item(A, "Soda")] }), 201); assert.equal(n.delivery, undefined); err(await step(n.id, { phone: "1" }), 409, "not_delivery");
    err(await step(v.id, { phone: "1" }, B.cashier), 404, "not_found");
  });
  it("the details and the place can be corrected", async () => {
    const o = await made({}, { place: { lat: -6.77, lng: 39.24 } }); assert.deepEqual([o.delivery.lat, o.delivery.lng], [-6.77, 39.24]);
    const n = ok(await step(o.id, { customerName: "Amina J", phone: "0700", address: "", place: { lat: -6.8, lng: 39.2 } }));
    assert.deepEqual([n.customerName, n.delivery.phone, n.delivery.address, n.delivery.lat], ["Amina J", "0700", undefined, -6.8]);
    assert.equal(ok(await step(o.id, { place: null })).delivery.lat, undefined); err(await step(o.id, { place: { lat: 100, lng: 0 } }), 400, "invalid");
  });
});

describe("the rider's phone", () => {
  it("sees only its own orders on the road, shares its place, and says when it arrived", async () => {
    const mine = await made({}, { place: { lat: -6.75, lng: 39.28 } }), other = await made(), key = await linkOf(salum.id);
    ok(await step(mine.id, { step: "out", riderId: salum.id })); ok(await step(other.id, { step: "out", riderId: hassan.id }));
    const r = await rider(key, "GET", ""), body = ok(r); assert.deepEqual(body.orders.map((o: any) => o.id), [mine.id]);
    assert.equal(body.orders[0].collect, mine.total); assert.ok(!body.orders[0].items.some((i: any) => /Delivery/.test(i.name))); assert.ok(!/staff|payments|Hassan/.test(JSON.stringify(body)));
    ok(await rider(key, "PUT", "/place", { lat: -6.76, lng: 39.27, accuracy: 12.4 }));
    const p = ok(await api.get("/delivery/places", A.cashier)); assert.equal(p.mapsKey, "test-key"); assert.deepEqual(p.riders.map((x: any) => [x.id, x.lat, x.lng, x.accuracy]), [[salum.id, -6.76, 39.27, 12]]);
    err(await api.get("/delivery/places", A.waiter), 403, "forbidden"); assert.deepEqual(ok(await api.get("/delivery/places", B.cashier)).riders, []);
    err(await rider(key, "POST", `/orders/${other.id}/done`), 404, "not_found");
    assert.deepEqual(ok(await rider(key, "POST", `/orders/${mine.id}/done`)).orders, []); assert.ok(ok(await api.get(`/orders/${mine.id}`, A.cashier)).delivery.doneAt);
    ok(await rider(key, "DELETE", "/place")); assert.deepEqual(ok(await api.get("/delivery/places", A.cashier)).riders, []);
  });
  it("a new link ends the old one; a removed rider, a wrong key and other pages get nothing", async () => {
    const old = await linkOf(salum.id), now = await linkOf(salum.id); err(await rider(old, "GET", ""), 401, "unauthorized"); ok(await rider(now, "GET", ""));
    for (const bad of ["", "x", `${A.code}.nope`, `${B.code}.${now.split(".")[1]}`, `NOPE.${now.split(".")[1]}`]) err(await rider(bad, "GET", ""), 401, "unauthorized");
    err(await api.get("/snapshot", now), 401, "unauthorized"); err(await api.call("PUT", "/rider/place", { body: { lat: 0, lng: 0 }, headers: { "x-delve-rider": now, origin: "https://evil.example" } }), 403, "forbidden");
    err(await api.post(`/delivery/riders/${uuid()}/link`, A.cashier), 404, "not_found"); err(await api.post(`/delivery/riders/${salum.id}/link`, B.cashier), 404, "not_found");
    ok(await api.patch("/business", A.manager, { delivery: { ...setup, riders: [hassan] } })); err(await rider(now, "GET", ""), 401, "unauthorized"); ok(await api.patch("/business", A.manager, { delivery: setup }));
  });
});

describe("on the device, without internet", () => {
  const biz = { id: uuid(), vatRatePercent: 18, paymentMethods: ["cash"], delivery: setup } as unknown as Business;
  const create = (role = "cashier", fee = 5000): Op => { const op: Op = { t: "create", orderId: uuid(), type: "takeaway", customerName: "Amina", staffId: "s", at: 1000, items: [{ id: uuid(), productId: "p", name: "Pilau", unitPrice: 8000, qty: 1 }], delivery: { phone: "1", area: "Masaki", fee, feeId: uuid(), feeProduct: biz.id, dueAt: 5, lat: 1, lng: 2 } }; check(op, null, role as never, biz); return op; };
  const no = (fn: () => unknown, code: string) => assert.throws(fn, (e) => e instanceof Rejected && e.code === code, code);
  it("the same bill and the same steps as the server, twice over", () => {
    const c = create(); let o = applyOp(null, c, 18)!; assert.equal(o.total, 13000); assert.equal(applyOp(o, c, 18), o);
    const body = requestOf(c).body as any; assert.deepEqual(body.delivery.place, { lat: 1, lng: 2 }); assert.equal(body.delivery.feeProduct, undefined); assert.equal(body.items.length, 1);
    no(() => create("waiter"), "forbidden"); no(() => create("cashier", 1), "price_changed");
    const go: Op = { t: "deliver", orderId: o.id, at: 2000, step: "out", riderId: salum.id, riderName: "Salum" }; no(() => check(go, o, "cashier", biz), "unsent_items");
    o = applyOp(o, { t: "send", orderId: o.id, at: 1500, skip: [biz.id] }, 18)!; assert.deepEqual(o.items.map((i) => i.status), ["new", "served"]); assert.equal(stageOf(o), "cook");
    check(go, o, "cashier", biz); no(() => check(go, o, "waiter", biz), "forbidden"); no(() => check({ ...go, step: "done" } as Op, o, "cashier", biz), "invalid"); no(() => check({ ...go, riderId: undefined } as Op, o, "cashier", biz), "invalid");
    o = applyOp(applyOp(o, go, 18), go, 18)!; assert.equal(stageOf(o), "out"); o = applyOp(o, { ...go, at: 3000, step: "done" } as Op, 18)!; assert.deepEqual([o.delivery!.outAt, o.delivery!.doneAt, stageOf(o)], [2000, 3000, "done"]);
    assert.equal(deliveriesOf([o], 0).length, 1); assert.equal(deliveriesOf([{ ...o, status: "paid", closedAt: 5 } as Order], 10).length, 0);
  });
});

describe("places people send", () => {
  it("reads WhatsApp, Google Maps and plain numbers, and nothing else", () => {
    const p = { lat: -6.7724, lng: 39.2432 };
    for (const s of ["-6.7724,39.2432", "-6.7724 39.2432", "(-6.7724, 39.2432)", "https://maps.google.com/?q=-6.7724,39.2432", "https://maps.google.com/maps?q=-6.7724%2C39.2432&z=17&hl=en", "https://www.google.com/maps/@-6.7724,39.2432,17z", "https://www.google.com/maps/place/X/@-6.7,39.2,17z/data=!3d-6.7724!4d39.2432", "geo:-6.7724,39.2432", "Here: https://www.google.com/maps/search/?api=1&query=-6.7724,39.2432 thanks"]) assert.deepEqual(placeIn(s), p, s);
    for (const s of ["", "Masaki", "0700 000 111", "https://maps.app.goo.gl/abc", "123,456", "0,0"]) assert.equal(placeIn(s), null, s);
    assert.ok(isShortLink("https://maps.app.goo.gl/abc")); assert.ok(Math.abs(metres(p, { lat: -6.7814, lng: 39.2432 }) - 1000) < 10);
  });
});
