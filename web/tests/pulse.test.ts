/* eslint-disable @typescript-eslint/no-explicit-any */
// Kitchen Pulse: the estimate as arithmetic, and the promised time, delays and figures against the real server.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { cleanup, client, openSse, startServer, type Api, type Server } from "./harness.ts";
import { tenant, uuid, type Tenant } from "./fixtures.ts";
import { PosEngine, type View } from "../src/lib/pos/engine.ts";
import { Rejected } from "../src/lib/pos/ops.ts";
import { estimate, measure, MIN, outdated, sooner } from "../src/lib/pos/pulse.ts";
import type { Business, Order, Product } from "../src/lib/types.ts";

describe("kitchen pulse: the rule", () => {
  const T0 = Date.UTC(2027, 0, 5, 12, 0), at = (m: number) => T0 + m * MIN;
  const products = [["grill", "g", true], ["pan", "p", true], ["soda", "d", false]].map(([id, categoryId, needsPrep]) => ({ id, categoryId, needsPrep }) as unknown as Product);
  const business = (delays?: any[]) => ({ pulse: { base: 6, per: 1.5, spread: 8, delays } }) as unknown as Business;
  const line = (productId: string, qty: number, sent: number | null, status = "new", ready?: number) => ({ id: uuid(), productId, qty, voided: false, status, sentAt: sent === null ? undefined : at(sent), readyAt: ready === undefined ? undefined : at(ready) });
  const o = (id: string, items: any[], more: object = {}) => ({ id, status: "open", items, ...more }) as unknown as Order;
  const run = (orders: Order[], id: string, now: number, delays?: any[]) => estimate({ orders, products, business: business(delays), now: at(now) }, orders.find((x) => x.id === id)!);
  it("counts only what was in the kitchen before it, on whole five minutes", () => {
    const mine = o("m", [line("grill", 2, 10), line("soda", 3, 10, "served")]), others = [o("a", [line("pan", 4, 5)]), o("b", [line("pan", 9, 11)]), o("c", [line("pan", 9, 4)], { status: "void" }), o("d", [line("pan", 5, 1, "ready", 8)]), o("e", [line("pan", 2, 1, "served", 12)]), o("f", [line("pan", 7, -300)])];
    const e = run([mine, ...others], "m", 10)!;   // 4 + 2 ahead, 2 own: 6 + 12 = 18 minutes after 12:10
    assert.deepEqual([e.ahead, e.own, e.behind], [6, 2, 0]); assert.deepEqual([e.from, e.to], [at(25), at(40)]);
    assert.equal(run([mine, ...others], "m", 14)!.from, e.from);                              // time passing changes nothing by itself
    assert.equal(run([mine, ...others, o("z", [line("grill", 20, 12)])], "m", 14)!.to, e.to);   // nor do later orders
  });
  it("moves on when the queue stands still, and is silent once the food is ready", () => {
    const mine = o("m", [line("grill", 2, 10)]), a = o("a", [line("pan", 4, 5)]), late = run([mine, a], "m", 40)!;
    assert.ok(late.behind > 0); assert.equal(late.from, at(45)); assert.equal(run([o("m", [line("grill", 2, 10, "ready", 20)]), a], "m", 40), null); assert.equal(run([o("m", [line("soda", 1, 10, "served")])], "m", 11), null);
    assert.equal(estimate({ orders: [], products, business: {} as Business, now: T0 }, mine), null);
  });
  it("a slow grill delays only orders with something from it; the longest delay counts and it ends", () => {
    const g = o("g1", [line("grill", 1, 0)]), p = o("p1", [line("pan", 1, 0)]), d = [{ categoryId: "g", minutes: 20, until: at(60), by: "x" }, { minutes: 5, until: at(60), by: "x" }];
    const was = run([g], "g1", 1)!; assert.equal(run([g], "g1", 1, d)!.from - was.from, 20 * MIN); assert.equal(run([g], "g1", 1, d)!.delay!.minutes, 20); assert.equal(run([p], "p1", 1, d)!.delay!.minutes, 5);
    assert.equal(run([p], "p1", 1, d.slice(0, 1))!.delay, undefined); assert.equal(run([g], "g1", 1, [{ ...d[0], until: at(0.5) }])!.from, was.from);
  });
  it("asks for a new time only when the old one no longer holds", () => {
    const p = (from: number, to: number) => o("x", [], { promise: { from: at(from), to: at(to), at: T0, times: 1 } }), e = (from: number, to: number) => ({ from: at(from), to: at(to) }) as any;
    assert.ok(!outdated(p(20, 30), e(25, 35))); assert.ok(outdated(p(20, 30), e(25, 40))); assert.ok(outdated(p(20, 25), e(25, 30))); assert.ok(!outdated(o("x", []), e(1, 2))); assert.ok(!outdated(p(20, 30), null));
    assert.ok(sooner(p(30, 40), e(20, 30))); assert.ok(!sooner(p(30, 40), e(25, 35)));
  });
  it("measures a kitchen's own numbers, and not from too little", () => {
    const l = Array.from({ length: 60 }, (_, i) => ({ queue: i % 12, minutes: 9 + 2 * (i % 12) + (i % 3) }));
    const m = measure(l)!; assert.ok(Math.abs(m.per - 2) < 0.15 && m.base >= 8 && m.base <= 10, JSON.stringify(m)); assert.equal(m.spread, 5);
    assert.equal(measure(l.slice(0, 29)), null); assert.equal(measure(l.map((x) => ({ ...x, minutes: 0 }))), null); assert.ok(measure(l.map((x) => ({ queue: 3, minutes: x.minutes })))!.per === 0);
  });
});

describe("kitchen pulse: the server and the till", () => {
  let srv: Server, api: Api, A: Tenant, R: Tenant;
  before(async () => { srv = await startServer("a"); api = client(srv); A = await tenant(api, "restaurant", "Pulse A"); R = await tenant(api, "retail", "Pulse R"); }, { timeout: 300_000 });
  after(() => cleanup(srv));
  const patch = (t: Tenant, who: string, pulse: any) => api.patch("/business", who, { pulse }).then((r) => ({ ...r, t }));
  const send = async (qty = 1) => { const id = uuid(), item = uuid(); await api.post("/orders", A.waiter, { id, type: "dine_in", tableId: A.tableId, items: [{ id: item, productId: A.product["Chips Kuku"].id, qty }] }); await api.post(`/orders/${id}/send`, A.waiter, {}); return { id, item }; };
  const mark = (x: { id: string; item: string }, s: string, who = A.kitchen) => api.post(`/orders/${x.id}/items/${x.item}/status`, who, { status: s });
  const later = (m: number) => ({ from: Date.now() + m * MIN, to: Date.now() + (m + 10) * MIN });

  it("is off until a manager turns it on, with sensible numbers, for restaurants", async () => {
    assert.equal((await api.get("/snapshot", A.owner)).body.business.pulse, undefined); assert.equal((await api.put("/kitchen/delay", A.kitchen, { minutes: 10 })).body.error, "pulse_off");
    const p = { base: 6, per: 1.5, spread: 8 }; assert.equal((await patch(A, A.waiter, p)).status, 403); assert.ok((await patch(R, R.owner, p)).status >= 400); assert.equal((await patch(A, A.manager, { ...p, per: 99 })).status, 400);
    assert.deepEqual((await patch(A, A.manager, p)).body.pulse, p);
  });
  it("records when food was finished, once, however it left the kitchen", async () => {
    const a = await send(), get = async (x: any) => (await api.get(`/orders/${x.id}`, A.owner)).body.items[0];
    await mark(a, "preparing"); assert.equal((await get(a)).readyAt, undefined); await mark(a, "ready"); const t = (await get(a)).readyAt; assert.ok(t); await mark(a, "served", A.waiter); assert.equal((await get(a)).readyAt, t);
    const b = await send(); await mark(b, "served", A.waiter); assert.ok((await get(b)).readyAt);
    const id = uuid(); await api.post("/orders", A.waiter, { id, type: "takeaway", items: [{ id: uuid(), productId: A.product.Soda.id, qty: 1 }] }); await api.post(`/orders/${id}/send`, A.waiter, {}); assert.equal((await get({ id })).readyAt, undefined);
  });
  it("a promised time is a person's word: who, when, how often", async () => {
    const a = await send(), url = `/orders/${a.id}/promise`, p = later(20);
    assert.equal((await api.post(url, A.kitchen, p)).status, 403); assert.equal((await api.post(url, A.waiter, { from: p.to, to: p.from })).status, 400); assert.equal((await api.post(url, A.waiter, later(3000))).status, 422);
    assert.deepEqual({ ...(await api.post(url, A.waiter, p)).body.promise, at: 0 }, { ...p, at: 0, by: "waiter", times: 1 }); assert.equal((await api.post(url, A.waiter, p)).body.promise.times, 1);
    assert.equal((await api.post(url, A.manager, later(30))).body.promise.times, 2);
    const id = uuid(); await api.post("/orders", A.waiter, { id, type: "takeaway", items: [{ id: uuid(), productId: A.product["Chips Kuku"].id, qty: 1 }] }); assert.equal((await api.post(`/orders/${id}/promise`, A.waiter, p)).body.error, "nothing_to_send");
  });
  it("the kitchen, not the waiter, says it is behind; one entry per station, and saving the numbers keeps it", async () => {
    const cat = (await api.get("/snapshot", A.kitchen)).body.categories[0].id, put = (b: any, who = A.kitchen) => api.put("/kitchen/delay", who, b);
    assert.equal((await put({ minutes: 10 }, A.waiter)).status, 403); assert.equal((await put({ categoryId: uuid(), minutes: 10 })).status, 422); await put({ categoryId: cat, minutes: 10 }); await put({ minutes: 5 });
    const b = (await put({ categoryId: cat, minutes: 20 })).body; assert.deepEqual(b.pulse.delays.map((d: any) => [d.categoryId, d.minutes, d.by]), [[undefined, 5, "kitchen"], [cat, 20, "kitchen"]]); assert.ok(b.pulse.delays[0].until - Date.now() < 61 * MIN);
    assert.equal((await patch(A, A.manager, { base: 7, per: 1.5, spread: 8 })).body.pulse.delays.length, 2); await put({ minutes: 0 }); assert.equal((await put({ categoryId: cat, minutes: 0 })).body.pulse.delays, undefined);
  });
  it("without internet: estimate, promise and ready times work, arrive in order, and the till hears about a slow kitchen", async () => {
    const until = async (e: PosEngine, ok: (v: View) => unknown, what: string) => { for (let i = 0; i < 800; i++) { if (ok(e.view())) return e.view(); await new Promise((r) => setTimeout(r, 10)); } throw new Error(`never reached: ${what}`); };
    const store = new Map<string, string>(); let up = true;
    const e = new PosEngine({ newId: uuid, now: Date.now, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) },
      fetch: (async (u: string, i: RequestInit) => { if (!up) throw new TypeError("offline"); return fetch(srv.base + u, { ...i, credentials: undefined, cache: undefined, headers: { ...(i.headers as object), authorization: `Bearer ${A.manager}` } }); }) as unknown as typeof fetch,
      stream: (url, h) => { let shut = false, seen = 0, s: any; const stop = () => { shut = true; clearInterval(t); s?.close(); }, t = setInterval(() => { if (!up) { stop(); h.error(true); return; } while (s && seen < s.events.length) h.change(JSON.stringify(s.events[seen++].data)); }, 10); void openSse(srv, url.replace("/api/v1", ""), A.manager).then((x) => { if (shut) return x.close(); s = x; h.open(); }).catch(() => { if (!shut) { stop(); h.error(true); } }); return { close: stop }; } });
    e.start(); await until(e, (v) => v.conn === "live", "live"); up = false;
    const id = e.create({ type: "takeaway", items: [{ productId: A.product["Chips Kuku"].id, qty: 3 }] }), of = () => e.view().orders.find((o) => o.id === id)!, est = () => { const v = e.view(); return estimate({ orders: v.orders, products: v.products, business: v.business!, now: Date.now() + v.skew }, of()); };
    assert.throws(() => e.promise(id, 1, 2), (x) => x instanceof Rejected && x.code === "nothing_to_send"); e.sendToKitchen(id); const first = est()!; assert.equal(first.own, 3); e.promise(id, first.from, first.to); assert.equal(of().promise!.times, 1); assert.ok(!outdated(of(), est()));
    up = true; e.wake(); await until(e, (v) => v.pending === 0 && v.conn === "live" && of().promise?.by, "sent"); assert.deepEqual(e.view().failed, []);
    await api.put("/kitchen/delay", A.kitchen, { minutes: 20 }); await until(e, (v) => v.business?.pulse?.delays?.length, "delay heard"); assert.ok(outdated(of(), est())); assert.equal(of().promise!.to, first.to);   // the guest's time stands until somebody says so
    assert.ok(await e.delay(undefined, 0)); assert.ok(!outdated(of(), est()));
    up = false; e.status(id, of().items[0].id, "ready"); assert.ok(of().items[0].readyAt); assert.equal(est(), null); up = true; e.wake(); await until(e, (v) => v.pending === 0, "ready sent"); e.stop();
  });
  it("the owner sees kept and broken promises, and the kitchen's own numbers after enough orders", async () => {
    for (const to of [30, -1]) { const a = await send(); await api.post(`/orders/${a.id}/promise`, A.waiter, { from: Date.now() - 5 * MIN, to: Date.now() + to * MIN }); await mark(a, "ready"); }
    assert.equal((await api.get("/kitchen/pulse", A.waiter)).status, 403);
    // The second promise ended before the order began, which the server refuses: make it by hand.
    const files = readdirSync(path.join(srv.dataDir, "customers")).filter((f) => f.endsWith(".db")).map((f) => path.join(srv.dataDir, "customers", f)), db = files.map((f) => new DatabaseSync(f, { timeout: 5000 })).find((d) => d.prepare("SELECT 1 FROM businesses WHERE code = ?").get(A.code))!;
    const one = await send(); await api.post(`/orders/${one.id}/promise`, A.waiter, later(5)); await api.post(`/orders/${one.id}/promise`, A.waiter, later(9)); await mark(one, "ready"); db.prepare("UPDATE orders SET promise = json_set(promise, '$.to', ?) WHERE id = ?").run(Date.now() - 60 * MIN, one.id);
    const r = (await api.get("/kitchen/pulse", A.owner)).body; assert.deepEqual([r.promised, r.kept, r.late, r.moved], [3, 2, 1, 1]); assert.equal(r.measured, undefined);
    // Forty orders on an earlier day, one at a time, each twelve minutes and two for every dish.
    const row = db.prepare("SELECT * FROM order_items WHERE id = ?").get(one.item) as any, ord = db.prepare("SELECT * FROM orders WHERE id = ?").get(one.id) as any, ins = (t: string, x: any) => db.prepare(`INSERT INTO ${t} (${Object.keys(x).join(",")}) VALUES (${Object.keys(x).map(() => "?").join(",")})`).run(...Object.values(x) as any[]);
    db.function("claim_id", { varargs: true }, () => 1); const trig = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'").all() as any[]).map((x) => x.name); for (const n of trig) db.exec(`DROP TRIGGER ${n}`);
    for (let i = 0; i < 40; i++) { const at = Date.now() - 2 * 86_400_000 + i * 60 * MIN - 40 * 60 * MIN, id = uuid(), qty = 1 + (i % 6); ins("orders", { ...ord, id, number: 5000 + i, promise: null, createdAt: at }); ins("order_items", { ...row, id: uuid(), orderId: id, qty, sentAt: at, readyAt: at + (12 + 2 * qty) * MIN }); }
    db.close(); const m = (await api.get("/kitchen/pulse", A.owner)).body; assert.ok(m.finished >= 40); assert.ok(Math.abs(m.measured.per - 2) <= 0.2 && Math.abs(m.measured.base - 12) <= 1, JSON.stringify(m)); assert.ok(m.typical >= 14 && m.typical <= 24);
  });
});
