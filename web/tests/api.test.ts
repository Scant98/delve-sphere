/* eslint-disable @typescript-eslint/no-explicit-any */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanup, client, startServer, PROVISION_KEY, type Api, type Server } from "./harness.ts";
import { item, newOrder, product, tenant, uuid, type Tenant } from "./fixtures.ts";
import { vatOf } from "../src/lib/money.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant;
const ok = (r: { status: number; body: any }, status = 200) => assert.equal(r.status, status, JSON.stringify(r.body));
const err = (r: { status: number; body: any }, status: number, code: string) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  assert.equal(r.body.error, code, JSON.stringify(r.body));
  assert.equal(typeof r.body.message, "string");
};
const pay = (t: string, orderId: string, body: Record<string, unknown>) => api.post(`/orders/${orderId}/payments`, t, { id: uuid(), ...body });

before(async () => {
  srv = await startServer("a", { TRUST_PROXY: "1" });
  api = client(srv);
  A = await tenant(api, "restaurant", "Alpha Grill");
  B = await tenant(api, "restaurant", "Bravo Bar");
}, { timeout: 300_000 });
after(() => cleanup(srv));

describe("health, headers, provisioning", () => {
  it("health is public; security headers are present", async () => {
    const r = await api.get("/health");
    ok(r); assert.equal(r.body.ok, true);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.equal(r.headers.get("x-frame-options"), "DENY");
    assert.match(r.headers.get("content-security-policy") ?? "", /default-src 'none'/);
    assert.equal(r.headers.get("x-powered-by"), null);
  });

  it("POST /businesses needs the provision key (constant-time compare, no key leaks)", async () => {
    const body = { name: "X", vertical: "retail", owner: { name: "O", username: "own", pin: "1234" } };
    err(await api.call("POST", "/businesses", { body }), 403, "forbidden");
    err(await api.call("POST", "/businesses", { body, headers: { "x-provision-key": "nope" } }), 403, "forbidden");
    err(await api.call("POST", "/businesses", { body, headers: { "x-provision-key": PROVISION_KEY + "x" } }), 403, "forbidden");
    const good = await api.call("POST", "/businesses", { body, headers: { "x-provision-key": PROVISION_KEY } });
    ok(good, 201);
    assert.match(good.body.business.code, /^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal(good.body.business.vertical, "retail");
    assert.deepEqual(good.body.business.modules, ["counter"]);
    assert.ok(good.body.token.length >= 40);
    ok(await api.get("/me", good.body.token));
    // validation
    err(await api.call("POST", "/businesses", { body: { ...body, vertical: "hotel" }, headers: { "x-provision-key": PROVISION_KEY } }), 400, "invalid");
    err(await api.call("POST", "/businesses", { body: { ...body, owner: { ...body.owner, pin: "12" } }, headers: { "x-provision-key": PROVISION_KEY } }), 400, "invalid");
  });

  it("sampleData seeds menu (+tables for restaurant, none for retail)", async () => {
    const s = await api.get("/snapshot", A.owner);
    assert.equal(s.body.products.length, 12);
    assert.equal(s.body.tables.length, 8);
    assert.equal(s.body.categories.length, 3);
    assert.equal(s.body.business.vatRatePercent, 18);
    assert.deepEqual(s.body.business.modules, ["waiter", "counter", "kitchen"]);
    assert.equal(s.body.products.find((p: any) => p.name === "Soda").needsPrep, false);
    assert.equal(s.body.products.find((p: any) => p.name === "Chips Kuku").price, 8000);
  });
});

describe("auth: login, rate limit, sessions", () => {
  it("same 401 for unknown business / unknown user / bad PIN; success returns token+staff+business and cookie", async () => {
    const a = await api.login("ZZZZZZ", "boss", "123456");
    const b = await api.login(A.code, "ghost", "123456");
    const c = await api.login(A.code, "boss", "000000");
    for (const r of [a, b, c]) err(r, 401, "unauthorized");
    assert.deepEqual(a.body, b.body); assert.deepEqual(b.body, c.body);
    const l = await api.login(A.code.toLowerCase(), "BOSS", "123456");   // code + username are case-insensitive
    ok(l);
    assert.equal(l.body.staff.username, "boss");
    assert.equal(l.body.staff.pin, undefined);
    assert.equal(l.body.business.code, A.code);
    const cookie = l.headers.get("set-cookie") ?? "";
    assert.match(cookie, /^delve_session=[\w-]+/);
    assert.match(cookie, /HttpOnly/i); assert.match(cookie, /SameSite=Lax/i); assert.match(cookie, /Max-Age=2592000/);
  });

  it("wrong PINs never lock anyone out; after five, a wrong answer only takes longer", async () => {
    const t = await tenant(api, "restaurant", "Rate Co"), ip = { "x-forwarded-for": "203.0.113.77" };
    const time = async (pin: string) => { const at = Date.now(), r = await api.login(t.code, "cashier", pin, ip); return { r, ms: Date.now() - at }; };
    for (let i = 0; i < 5; i++) { const { r, ms } = await time("999999"); err(r, 401, "unauthorized"); assert.ok(ms < 1500, `${ms} ms`); }
    for (let i = 0; i < 2; i++) { const { r, ms } = await time("999999"); err(r, 401, "unauthorized"); assert.ok(ms >= 1900, `${ms} ms`); }
    const right = await time("654321"); ok(right.r); assert.ok(right.ms < 1500, `${right.ms} ms`);
    ok(await api.login(t.code, "waiter", "654321", ip));                              // the others on the same internet connection too
    const again = await time("999999"); assert.ok(again.ms >= 1900, "the answer time does not tell that someone just signed in");
  });

  it("a flood of guesses for one username is told to wait seconds, and keeps nobody out who signs in from elsewhere", async () => {
    const t = await tenant(api, "retail", "Flood Co"), there = { "x-forwarded-for": "203.0.113.78" };
    const flood = Promise.all(Array.from({ length: 30 }, () => api.login(t.code, "cashier", "999999", there)));
    await new Promise((r) => setTimeout(r, 700));
    ok(await api.login(t.code, "cashier", "654321")); ok(await api.login(t.code, "boss", "123456", there));
    const all = await flood, told = all.filter((r) => r.status === 429);
    assert.ok(told.length >= 15, `${told.length}`); told.forEach((r) => assert.equal(r.headers.get("retry-after"), "3"));
    ok(await api.login(t.code, "cashier", "654321", there));
  });

  it("bearer and cookie both authenticate; logout kills the session; bad/empty tokens are 401", async () => {
    err(await api.get("/me"), 401, "unauthorized");
    err(await api.get("/me", "garbage"), 401, "unauthorized");
    const l = await api.login(A.code, "boss", "123456");
    const cookie = (l.headers.get("set-cookie") ?? "").split(";")[0];
    ok(await api.get("/me", undefined, { cookie }));
    ok(await api.get("/me", l.body.token));
    // CSRF belt-and-braces: cookie-authenticated write from a foreign origin is refused
    const evil = await api.call("PATCH", "/business", { headers: { cookie, origin: "http://evil.example" }, body: { name: "Hacked" } });
    err(evil, 403, "forbidden");
    const out = await api.call("POST", "/auth/logout", { headers: { cookie }, body: {} });
    ok(out);
    assert.match(out.headers.get("set-cookie") ?? "", /Max-Age=0/);
    err(await api.get("/me", l.body.token), 401, "unauthorized");
    err(await api.get("/me", undefined, { cookie }), 401, "unauthorized");
  });

  it("deactivating staff revokes their sessions immediately; PIN change revokes old sessions", async () => {
    const id = uuid();
    ok(await api.put(`/staff/${id}`, A.owner, { name: "Temp", username: "temp", role: "waiter", pin: "1111" }), 201);
    const t1 = (await api.login(A.code, "temp", "1111")).body.token;
    ok(await api.get("/me", t1));
    ok(await api.put(`/staff/${id}`, A.owner, { name: "Temp", username: "temp", role: "waiter", pin: "2222" }));
    err(await api.get("/me", t1), 401, "unauthorized");
    err(await api.login(A.code, "temp", "1111"), 401, "unauthorized");
    const t2 = (await api.login(A.code, "temp", "2222")).body.token;
    ok(await api.del(`/staff/${id}`, A.owner));
    err(await api.get("/me", t2), 401, "unauthorized");
    err(await api.login(A.code, "temp", "2222"), 401, "unauthorized");
  });
});

describe("role matrix", () => {
  it("waiter: can order, cannot pay / void / edit catalog / read reports / manage webhooks", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Chips Kuku")]);
    err(await pay(A.waiter, o.id, { method: "cash", amount: 8000 }), 403, "forbidden");
    err(await api.post(`/orders/${o.id}/void`, A.waiter, {}), 403, "forbidden");
    err(await api.put(`/products/${uuid()}`, A.waiter, { categoryId: uuid(), name: "x", price: 1 }), 403, "forbidden");
    err(await api.put(`/staff/${uuid()}`, A.waiter, { name: "x", username: "xxx", role: "waiter", pin: "1234" }), 403, "forbidden");
    err(await api.get("/reports/summary", A.waiter), 403, "forbidden");
    err(await api.get("/webhooks", A.waiter), 403, "forbidden");
    err(await api.patch("/business", A.waiter, { name: "x" }), 403, "forbidden");
    ok(await api.post(`/orders/${o.id}/send`, A.waiter));
    ok(await api.post(`/orders/${o.id}/bill`, A.waiter));
  });

  it("cashier: can pay, cannot void, cannot edit sent items, cannot start kitchen work", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    ok(await api.post(`/orders/${o.id}/send`, A.waiter));
    const it0 = (await api.get(`/orders/${o.id}`, A.cashier)).body.items[0];
    err(await api.post(`/orders/${o.id}/void`, A.cashier, {}), 403, "forbidden");
    err(await api.patch(`/orders/${o.id}/items/${it0.id}`, A.cashier, { voided: true }), 403, "forbidden");
    err(await api.post(`/orders/${o.id}/items/${it0.id}/status`, A.cashier, { status: "preparing" }), 403, "forbidden");
    ok(await pay(A.cashier, o.id, { method: "cash", amount: 6000 }), 201);
  });

  it("kitchen: cannot add items / send / bill / pay / create orders; can prepare, cannot serve", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    ok(await api.post(`/orders/${o.id}/send`, A.waiter));
    err(await api.post("/orders", A.kitchen, { id: uuid(), type: "takeaway", items: [] }), 403, "forbidden");
    err(await api.post(`/orders/${o.id}/items`, A.kitchen, { items: [item(A, "Soda")] }), 403, "forbidden");
    err(await api.post(`/orders/${o.id}/send`, A.kitchen), 403, "forbidden");
    err(await api.post(`/orders/${o.id}/bill`, A.kitchen), 403, "forbidden");
    err(await pay(A.kitchen, o.id, { method: "cash", amount: 6000 }), 403, "forbidden");
    const iid = (await api.get(`/orders/${o.id}`, A.kitchen)).body.items[0].id;
    ok(await api.post(`/orders/${o.id}/items/${iid}/status`, A.kitchen, { status: "preparing" }));
    ok(await api.post(`/orders/${o.id}/items/${iid}/status`, A.kitchen, { status: "ready" }));
    err(await api.post(`/orders/${o.id}/items/${iid}/status`, A.kitchen, { status: "served" }), 403, "forbidden");
    ok(await api.post(`/orders/${o.id}/items/${iid}/status`, A.waiter, { status: "served" }));
  });

  it("manager: can void, edit sent items, read reports, manage webhooks and catalog", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    ok(await api.post(`/orders/${o.id}/send`, A.waiter));
    const iid = (await api.get(`/orders/${o.id}`, A.manager)).body.items[0].id;
    ok(await api.patch(`/orders/${o.id}/items/${iid}`, A.manager, { qty: 2 }));
    ok(await api.post(`/orders/${o.id}/void`, A.manager, { reason: "test" }));
    ok(await api.get("/reports/summary", A.manager));
    ok(await api.get("/webhooks", A.manager));
    ok(await api.put(`/categories/${uuid()}`, A.manager, { name: "Desserts" }), 201);
  });

  it("staff admin: manager cannot create/edit owners or managers; last owner is protected; no self delete", async () => {
    err(await api.put(`/staff/${uuid()}`, A.manager, { name: "E", username: "evil1", role: "owner", pin: "1234" }), 403, "forbidden");
    err(await api.put(`/staff/${uuid()}`, A.manager, { name: "E", username: "evil2", role: "manager", pin: "1234" }), 403, "forbidden");
    const boss = (await api.get("/snapshot", A.owner)).body.staff.find((s: any) => s.username === "boss");
    err(await api.put(`/staff/${boss.id}`, A.manager, { name: "Boss", username: "boss", role: "owner", pin: "999999" }), 403, "forbidden");
    err(await api.del(`/staff/${boss.id}`, A.manager), 403, "forbidden");
    err(await api.del(`/staff/${boss.id}`, A.owner), 409, "self_delete");
    err(await api.put(`/staff/${boss.id}`, A.owner, { name: "Boss", username: "boss", role: "manager" }), 403, "forbidden");  // cannot demote self
    ok(await api.put(`/staff/${uuid()}`, A.manager, { name: "New Cashier", username: "newcash", role: "cashier", pin: "1234" }), 201);
    err(await api.put(`/staff/${uuid()}`, A.owner, { name: "Dup", username: "newcash", role: "cashier", pin: "1234" }), 409, "username_taken");
    // second owner, then the first can be demoted by the second but never the last one
    const o2 = uuid();
    ok(await api.put(`/staff/${o2}`, A.owner, { name: "Owner2", username: "owner2", role: "owner", pin: "123456" }), 201);
    const t2 = (await api.login(A.code, "owner2", "123456")).body.token;
    ok(await api.put(`/staff/${boss.id}`, t2, { name: "Boss", username: "boss", role: "manager" }));
    err(await api.del(`/staff/${o2}`, A.owner), 403, "forbidden");   // demoted ex-owner (a manager now) cannot manage the owner
    err(await api.put(`/staff/${o2}`, t2, { name: "Owner2", username: "owner2", role: "manager" }), 403, "forbidden");
    // restore boss to owner for later tests
    ok(await api.put(`/staff/${boss.id}`, t2, { name: "Boss", username: "boss", role: "owner" }));
  });
});

describe("cross-business isolation", () => {
  it("tenant A can never read, modify or collide with tenant B's data", async () => {
    const bo = await newOrder(api, B, B.waiter, [item(B, "Chips Kuku")]);
    const bItem = bo.items[0].id;
    for (const [method, p, body] of [
      ["GET", `/orders/${bo.id}`, undefined], ["GET", `/orders/${bo.id}/receipt`, undefined],
      ["POST", `/orders/${bo.id}/items`, { items: [item(A, "Soda")] }], ["POST", `/orders/${bo.id}/send`, {}], ["POST", `/orders/${bo.id}/bill`, {}],
      ["POST", `/orders/${bo.id}/payments`, { id: uuid(), method: "cash", amount: 1 }], ["POST", `/orders/${bo.id}/void`, {}],
      ["PATCH", `/orders/${bo.id}/items/${bItem}`, { qty: 5 }], ["POST", `/orders/${bo.id}/items/${bItem}/status`, { status: "preparing" }],
    ] as const) {
      const r = await api.call(method, p, { token: A.owner, body });
      assert.equal(r.status, 404, `${method} ${p} -> ${r.status} ${JSON.stringify(r.body)}`);
    }
    // B's order untouched
    const after = (await api.get(`/orders/${bo.id}`, B.owner)).body;
    assert.equal(after.items.length, 1); assert.equal(after.status, "open"); assert.equal(after.items[0].qty, 1);
    // id collisions are conflicts, never leaks
    err(await api.post("/orders", A.owner, { id: bo.id, type: "takeaway", items: [] }), 409, "id_conflict");
    err(await api.post("/orders", A.owner, { id: uuid(), type: "takeaway", items: [{ id: bItem, productId: A.product["Soda"].id, qty: 1 }] }), 409, "id_conflict");
    const bProd = B.product["Soda"].id, bCat = (await api.get("/snapshot", B.owner)).body.categories[0].id;
    err(await api.put(`/products/${bProd}`, A.owner, { categoryId: (await api.get("/snapshot", A.owner)).body.categories[0].id, name: "Steal", price: 1 }), 409, "id_conflict");
    err(await api.del(`/products/${bProd}`, A.owner), 404, "not_found");
    err(await api.del(`/categories/${bCat}`, A.owner), 404, "not_found");
    err(await api.put(`/tables/${(await api.get("/snapshot", B.owner)).body.tables[0].id}`, A.owner, { name: "x", seats: 2 }), 409, "id_conflict");
    // cannot order B's products or tables
    err(await api.post("/orders", A.owner, { id: uuid(), type: "takeaway", items: [{ id: uuid(), productId: bProd, qty: 1 }] }), 422, "invalid");
    err(await api.post("/orders", A.owner, { id: uuid(), type: "dine_in", tableId: (await api.get("/snapshot", B.owner)).body.tables[0].id }), 422, "invalid");
    // catalog write with B's category
    err(await api.put(`/products/${uuid()}`, A.owner, { categoryId: bCat, name: "x", price: 1 }), 422, "invalid");
    // snapshot, lists and events are scoped
    const snap = (await api.get("/snapshot", A.owner)).body;
    assert.ok(snap.orders.every((o: any) => o.id !== bo.id));
    assert.ok(snap.products.every((p: any) => p.id !== bProd));
    assert.equal(snap.business.id, A.businessId);
    const list = (await api.get("/orders?limit=200", A.owner)).body as any[];
    assert.ok(list.every((o) => o.id !== bo.id));
    const ev = (await api.get("/events?since=0&format=json", A.owner)).body.events as any[];
    assert.ok(ev.length > 0 && ev.every((e) => e.id !== bo.id));
    assert.ok(ev.every((e) => !JSON.stringify(e).includes(bo.id)));
    // webhooks of A are invisible to B
    const sum = (await api.get("/reports/summary", B.owner)).body;
    assert.equal(sum.orders, 0);
  });
});

describe("restaurant flow, money and VAT", () => {
  it("SPEC VAT vectors through the real API (rate 18): 11800->1800, 1000->153, 5500->839, 2500->381, 1->0, 4->1", async () => {
    const t = await tenant(api, "restaurant", "Vat Co");
    for (const [price, vat] of [[11800, 1800], [1000, 153], [5500, 839], [2500, 381], [1, 0], [3, 0], [4, 1]] as const) {
      const name = `V${price}`;
      await product(api, t, name, price, false);
      const o = await newOrder(api, t, t.waiter, [item(t, name)]);
      assert.equal(o.total, price); assert.equal(o.vat, vat, `vat of ${price}`);
      const paid = (await pay(t.cashier, o.id, { method: "cash", amount: price })).body;
      assert.equal(paid.status, "paid"); assert.equal(paid.vat, vat);
      const r = (await api.get(`/orders/${o.id}/receipt`, t.cashier)).body;
      assert.equal(r.vat, vat); assert.equal(r.net, price - vat); assert.equal(r.total, price); assert.equal(r.vatRatePercent, 18);
    }
    // rate 0: vat always 0
    ok(await api.patch("/business", t.owner, { vatRatePercent: 0 }));
    const o0 = await newOrder(api, t, t.waiter, [item(t, "V11800")]);
    assert.equal(o0.vat, 0);
    const p0 = (await pay(t.cashier, o0.id, { method: "cash", amount: 11800 })).body;
    assert.equal(p0.vat, 0);
    assert.equal((await api.get(`/orders/${o0.id}/receipt`, t.cashier)).body.vatRatePercent, 0);
    // changing the rate later never rewrites a paid receipt
    ok(await api.patch("/business", t.owner, { vatRatePercent: 18 }));
    const again = (await api.get(`/orders/${o0.id}/receipt`, t.cashier)).body;
    assert.equal(again.vat, 0); assert.equal(again.vatRatePercent, 0);
    err(await api.patch("/business", t.owner, { vatRatePercent: 31 }), 400, "invalid");
  });

  it("dine-in order end to end: send -> kitchen -> served -> bill -> split cash+M-Pesa -> paid -> receipt", async () => {
    const t = A;
    const prev = (await api.get("/orders?status=paid&limit=1", t.owner)).body[0]?.receiptNo ?? 0;
    const o = await newOrder(api, t, t.waiter, [item(t, "Chips Kuku", 1, "bila pilipili"), item(t, "Soda", 2), item(t, "Pilau")], { customerName: "Asha", note: "haraka" });
    assert.equal(o.status, "open"); assert.equal(o.total, 8000 + 3000 + 6000); assert.equal(o.vat, 2593); assert.equal(o.paid, 0);
    assert.equal(o.tableId, t.tableId); assert.equal(o.staffId, t.ids.waiter);
    assert.deepEqual(o.items.map((i: any) => i.status), ["draft", "draft", "draft"]);
    assert.equal(o.items[0].name, "Chips Kuku"); assert.equal(o.items[0].unitPrice, 8000); assert.equal(o.items[0].note, "bila pilipili");
    assert.ok(o.number > 0); assert.equal(o.customerName, "Asha");

    // add one more drafts (price snapshot), then send
    const more = (await api.post(`/orders/${o.id}/items`, t.waiter, { items: [item(t, "Chai ya Maziwa")] })).body;
    assert.equal(more.total, 18500);
    const sent = (await api.post(`/orders/${o.id}/send`, t.waiter)).body;
    assert.deepEqual(sent.items.map((i: any) => i.status), ["new", "served", "new", "new"]);   // drinks skip the kitchen
    assert.ok(sent.items.every((i: any) => i.sentAt > 0));
    err(await api.post(`/orders/${o.id}/send`, t.waiter), 409, "nothing_to_send");

    // later price change must not alter the order
    const snap = (await api.get("/snapshot", t.owner)).body;
    const cat = snap.categories[0].id;
    ok(await api.put(`/products/${t.product["Chips Kuku"].id}`, t.owner, { categoryId: cat, name: "Chips Kuku", price: 9999 }));
    assert.equal((await api.get(`/orders/${o.id}`, t.waiter)).body.total, 18500);
    ok(await api.put(`/products/${t.product["Chips Kuku"].id}`, t.owner, { categoryId: cat, name: "Chips Kuku", price: 8000 }));

    const [chips, , pilau, chai] = sent.items;
    const st = (iid: string, tok: string, status: string) => api.post(`/orders/${o.id}/items/${iid}/status`, tok, { status });
    ok(await st(chips.id, t.kitchen, "preparing"));
    ok(await st(chips.id, t.kitchen, "ready"));
    err(await st(chips.id, t.kitchen, "preparing"), 409, "invalid_transition");   // no going back
    ok(await st(chips.id, t.waiter, "served"));
    ok(await st(pilau.id, t.kitchen, "ready"));                    // skipping forward is allowed
    ok(await st(pilau.id, t.cashier, "served"));
    assert.equal((await st(pilau.id, t.cashier, "served")).status, 200);     // same status again: harmless no-op (outbox replay)
    ok(await st(chai.id, t.kitchen, "ready"));
    const draftItem = (await api.post(`/orders/${o.id}/items`, t.waiter, { items: [item(t, "Maji")] })).body.items.at(-1);
    err(await st(draftItem.id, t.kitchen, "preparing"), 409, "invalid_transition");  // drafts are not in the kitchen yet
    ok(await api.patch(`/orders/${o.id}/items/${draftItem.id}`, t.waiter, { voided: true }));

    const billing = (await api.post(`/orders/${o.id}/bill`, t.waiter)).body;
    assert.equal(billing.status, "billing");
    // split payment
    const p1 = await pay(t.cashier, o.id, { method: "cash", amount: 10000 });
    ok(p1, 201); assert.equal(p1.body.status, "billing"); assert.equal(p1.body.paid, 10000); assert.equal(p1.body.receiptNo, undefined);
    err(await pay(t.cashier, o.id, { method: "mpesa", amount: 8501, reference: "X" }), 409, "overpay");
    const p2 = await pay(t.cashier, o.id, { method: "mpesa", amount: 8500, reference: "QWE123" });
    ok(p2, 201);
    const done = p2.body;
    assert.equal(done.status, "paid"); assert.equal(done.paid, 18500); assert.equal(done.total, 18500);
    assert.equal(done.vat, vatOf(18500, 18)); assert.ok(done.closedAt > 0); assert.equal(done.receiptNo, prev + 1);
    assert.equal(typeof done.staffName, "string"); assert.ok(done.staffName.length > 0); // visible to every role without the staff list
    assert.equal(done.payments.length, 2); assert.equal(done.payments[1].reference, "QWE123"); assert.equal(done.payments[1].staffId, t.ids.cashier);
    assert.ok(done.items.every((i: any) => i.voided || i.status === "served" || i.status === "ready"));

    const r = (await api.get(`/orders/${o.id}/receipt`, t.waiter)).body;
    assert.equal(r.business.name, "Alpha Grill"); assert.equal(r.receiptNo, prev + 1); assert.equal(r.number, done.number);
    assert.equal(r.staffName, "waiter"); assert.equal(r.type, "dine_in"); assert.equal(typeof r.tableName, "string"); assert.equal(r.customerName, done.customerName); assert.equal(r.issuedAt, done.closedAt);
    assert.equal(r.total, 18500); assert.equal(r.vat + r.net, 18500); assert.equal(r.change, 0); assert.equal(r.payments.length, 2);
    assert.deepEqual(r.lines.map((l: any) => [l.name, l.qty, l.unitPrice, l.lineTotal]),
      [["Chips Kuku", 1, 8000, 8000], ["Soda", 2, 1500, 3000], ["Pilau", 1, 6000, 6000], ["Chai ya Maziwa", 1, 1500, 1500]]);   // voided Maji not on the receipt

    // closed means closed
    err(await api.post(`/orders/${o.id}/items`, t.waiter, { items: [item(t, "Soda")] }), 409, "order_closed");
    err(await pay(t.cashier, o.id, { method: "cash", amount: 1 }), 409, "order_closed");
    err(await api.post(`/orders/${o.id}/void`, t.manager, {}), 409, "order_closed");
    err(await api.patch(`/orders/${o.id}/items/${chips.id}`, t.manager, { qty: 3 }), 409, "order_closed");
    err(await api.post(`/orders/${o.id}/send`, t.waiter), 409, "order_closed");
  });

  it("receiptNo is sequential, cash overpay gives change, receipt only for paid orders", async () => {
    const t = A;
    const a = await newOrder(api, t, t.cashier, [item(t, "Pilau")], { type: "counter", tableId: undefined });
    err(await api.get(`/orders/${a.id}/receipt`, t.cashier), 409, "not_paid");
    const b = await newOrder(api, t, t.cashier, [item(t, "Pilau")], { type: "takeaway", tableId: undefined });
    const pa = (await pay(t.cashier, a.id, { method: "cash", amount: 10000 })).body;
    const pb = (await pay(t.cashier, b.id, { method: "tigopesa", amount: 6000, reference: "T1" })).body;
    assert.equal(pb.receiptNo, pa.receiptNo + 1);
    assert.equal(pa.paid, 10000); assert.equal((await api.get(`/orders/${a.id}/receipt`, t.cashier)).body.change, 4000);
    assert.equal(pa.tableId, undefined);
  });

  it("adding items to a billing order reopens it; partially paid orders stay open", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    assert.equal((await api.post(`/orders/${o.id}/bill`, A.waiter)).body.status, "billing");
    const re = (await api.post(`/orders/${o.id}/items`, A.waiter, { items: [item(A, "Soda")] })).body;
    assert.equal(re.status, "open"); assert.equal(re.total, 7500);
    const part = (await pay(A.cashier, o.id, { method: "cash", amount: 1000 })).body;
    assert.equal(part.status, "open"); assert.equal(part.paid, 1000);
    // auto-send of remaining drafts on payment
    assert.ok(part.items.every((i: any) => i.status !== "draft"));
  });
});

describe("idempotency (client ids) and error handling", () => {
  it("re-POST of the same order id: 201 then 200, one order, one number, one event", async () => {
    const id = uuid(), body = { id, type: "dine_in", tableId: A.tableId, items: [item(A, "Soda")] };
    const r1 = await api.post("/orders", A.waiter, body); ok(r1, 201);
    const r2 = await api.post("/orders", A.waiter, body); ok(r2, 200);
    const r3 = await api.post("/orders", A.waiter, { ...body, items: [] }); ok(r3, 200);
    assert.deepEqual(r2.body, r1.body); assert.equal(r3.body.items.length, 1);
    const ev = (await api.get("/events?since=0&format=json", A.owner)).body.events.filter((e: any) => e.id === id);
    assert.equal(ev.length, 1);
    assert.equal(((await api.get("/orders?limit=200", A.owner)).body as any[]).filter((o) => o.id === id).length, 1);
  });

  it("re-POST of items adds nothing, even after the order was paid; partial overlap adds only the new item", async () => {
    const o = await newOrder(api, A, A.waiter, []);
    const items = [item(A, "Soda"), item(A, "Maji")];
    const r1 = await api.post(`/orders/${o.id}/items`, A.waiter, { items }); ok(r1, 201);
    const r2 = await api.post(`/orders/${o.id}/items`, A.waiter, { items }); ok(r2, 200);
    assert.equal(r2.body.items.length, 2); assert.equal(r2.body.total, 2500);
    const extra = item(A, "Soda");
    const r3 = await api.post(`/orders/${o.id}/items`, A.waiter, { items: [items[0], extra] }); ok(r3, 201);
    assert.equal(r3.body.items.length, 3);
    const paid = await pay(A.cashier, o.id, { method: "cash", amount: 4000 });
    ok(paid, 201); assert.equal(paid.body.status, "paid");
    const replay = await api.post(`/orders/${o.id}/items`, A.waiter, { items }); ok(replay, 200);
    assert.equal(replay.body.items.length, 3);
    err(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [item(A, "Soda")] }), 409, "order_closed");
    err(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [{ ...items[0], id: items[0].id }, items[0]] }), 400, "invalid");  // duplicate ids in one request
  });

  it("re-POST of a payment never double-charges, including after the order is paid", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    const body = { id: uuid(), method: "mpesa", amount: 6000, reference: "R1" };
    const r1 = await api.post(`/orders/${o.id}/payments`, A.cashier, body); ok(r1, 201);
    assert.equal(r1.body.status, "paid");
    const r2 = await api.post(`/orders/${o.id}/payments`, A.cashier, body); ok(r2, 200);
    assert.equal(r2.body.payments.length, 1); assert.equal(r2.body.paid, 6000); assert.equal(r2.body.receiptNo, r1.body.receiptNo);
    // a *different* payment id on the paid order is a real second charge attempt -> refused
    err(await pay(A.cashier, o.id, { method: "mpesa", amount: 6000 }), 409, "order_closed");
    // payment id reuse on another order / tenant
    const o2 = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    err(await api.post(`/orders/${o2.id}/payments`, A.cashier, body), 409, "id_conflict");
    const ob = await newOrder(api, B, B.waiter, [item(B, "Pilau")]);
    err(await api.post(`/orders/${ob.id}/payments`, B.cashier, body), 409, "id_conflict");
  });

  it("validation and business errors", async () => {
    const o = await newOrder(api, A, A.waiter, []);
    err(await pay(A.cashier, o.id, { method: "cash", amount: 100 }), 409, "empty_order");
    err(await api.post(`/orders/${o.id}/bill`, A.waiter), 409, "empty_order");
    err(await api.post(`/orders/${o.id}/send`, A.waiter), 409, "nothing_to_send");
    ok(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [item(A, "Pilau")] }), 201);
    err(await pay(A.cashier, o.id, { method: "mpesa", amount: 6001 }), 409, "overpay");
    err(await pay(A.cashier, o.id, { method: "card", amount: 6001 }), 409, "overpay");
    err(await pay(A.cashier, o.id, { method: "paypal", amount: 100 }), 400, "invalid");
    err(await pay(A.cashier, o.id, { method: "cash", amount: 0 }), 400, "invalid");
    err(await pay(A.cashier, o.id, { method: "cash", amount: -5 }), 400, "invalid");
    err(await pay(A.cashier, o.id, { method: "cash", amount: 10.5 }), 400, "invalid");
    err(await api.post(`/orders/${o.id}/payments`, A.cashier, { method: "cash", amount: 100 }), 400, "invalid");   // no id
    err(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [{ id: uuid(), productId: A.product["Soda"].id, qty: 0 }] }), 400, "invalid");
    err(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [] }), 400, "invalid");
    err(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [{ id: "not-a-uuid", productId: A.product["Soda"].id, qty: 1 }] }), 400, "invalid");
    err(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [{ id: uuid(), productId: uuid(), qty: 1 }] }), 422, "invalid");
    err(await api.post("/orders/not-a-uuid/send", A.waiter), 400, "invalid");
    err(await api.post(`/orders/${uuid()}/send`, A.waiter), 404, "not_found");
    err(await api.get(`/orders/${uuid()}`, A.waiter), 404, "not_found");
    err(await api.post("/orders", A.waiter, { id: uuid(), type: "dine_in" }), 422, "invalid");     // dine_in needs a table
    err(await api.post("/orders", A.waiter, { id: uuid(), type: "dine_in", tableId: uuid() }), 422, "invalid");
    err(await api.post("/orders", A.waiter, { id: uuid(), type: "flying" }), 400, "invalid");
    const raw = await fetch(`${srv.base}/api/v1/orders`, { method: "POST", headers: { authorization: `Bearer ${A.waiter}`, "content-type": "application/json" }, body: "{oops" });
    assert.equal(raw.status, 400);
    // unavailable product
    const pid = A.product["Maji"].id, cat = (await api.get("/snapshot", A.owner)).body.categories[0].id;
    ok(await api.put(`/products/${pid}`, A.owner, { categoryId: cat, name: "Maji", price: 1000, needsPrep: false, available: false }));
    err(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [item(A, "Maji")] }), 409, "product_unavailable");
    ok(await api.put(`/products/${pid}`, A.owner, { categoryId: cat, name: "Maji", price: 1000, needsPrep: false, available: true }));
    ok(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [item(A, "Maji")] }), 201);
  });

  it("void rules: manager only, only without payments, idempotent, closes the order", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    const v = await api.post(`/orders/${o.id}/void`, A.manager, { reason: "mteja ameondoka" });
    ok(v); assert.equal(v.body.status, "void"); assert.equal(v.body.voidReason, "mteja ameondoka"); assert.ok(v.body.closedAt > 0);
    ok(await api.post(`/orders/${o.id}/void`, A.owner, {}));          // repeat = no-op
    err(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [item(A, "Soda")] }), 409, "order_closed");
    err(await pay(A.cashier, o.id, { method: "cash", amount: 6000 }), 409, "order_closed");
    err(await api.get(`/orders/${o.id}/receipt`, A.cashier), 409, "not_paid");
    const o2 = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    ok(await pay(A.cashier, o2.id, { method: "cash", amount: 1000 }), 201);   // partial
    err(await api.post(`/orders/${o2.id}/void`, A.manager, {}), 409, "has_payments");
    assert.equal((await api.get(`/orders/${o2.id}`, A.manager)).body.status, "open");
  });

  it("item edit rules: waiter/cashier only draft; manager any non-served; cannot drop total below paid", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau"), item(A, "Soda")]);
    const [pilau, soda] = o.items;
    const w = await api.patch(`/orders/${o.id}/items/${pilau.id}`, A.waiter, { qty: 3, note: "bila chumvi" });
    ok(w); assert.equal(w.body.total, 3 * 6000 + 1500); assert.equal(w.body.items[0].note, "bila chumvi");
    err(await api.patch(`/orders/${o.id}/items/${pilau.id}`, A.waiter, { qty: 0 }), 400, "invalid");
    err(await api.patch(`/orders/${o.id}/items/${pilau.id}`, A.waiter, {}), 400, "invalid");
    ok(await api.post(`/orders/${o.id}/send`, A.waiter));
    err(await api.patch(`/orders/${o.id}/items/${pilau.id}`, A.waiter, { qty: 1 }), 403, "forbidden");
    err(await api.patch(`/orders/${o.id}/items/${pilau.id}`, A.cashier, { voided: true }), 403, "forbidden");
    err(await api.patch(`/orders/${o.id}/items/${soda.id}`, A.manager, { qty: 9 }), 403, "forbidden");   // soda was auto-served: served items are frozen
    const m = await api.patch(`/orders/${o.id}/items/${pilau.id}`, A.manager, { qty: 2 });
    ok(m); assert.equal(m.body.total, 2 * 6000 + 1500);
    ok(await pay(A.cashier, o.id, { method: "cash", amount: 12000 }), 201);
    err(await api.patch(`/orders/${o.id}/items/${pilau.id}`, A.manager, { voided: true }), 409, "has_payments");
    const after = (await api.get(`/orders/${o.id}`, A.manager)).body;
    assert.equal(after.total, 13500); assert.equal(after.items[0].voided, false);   // rolled back
  });

  it("retail vertical: counter orders only, no tables, no waiter/kitchen staff", async () => {
    const R = await tenant(api, "retail", "Duka Test");
    const snap = (await api.get("/snapshot", R.owner)).body;
    assert.deepEqual(snap.tables, []); assert.equal(snap.products.length, 5);
    const p = snap.products[0];
    err(await api.post("/orders", R.owner, { id: uuid(), type: "dine_in", tableId: uuid() }), 422, "invalid");
    err(await api.post("/orders", R.owner, { id: uuid(), type: "takeaway" }), 422, "invalid");
    err(await api.put(`/tables/${uuid()}`, R.owner, { name: "T1", seats: 2 }), 422, "invalid");
    err(await api.put(`/staff/${uuid()}`, R.owner, { name: "W", username: "wwww", role: "waiter", pin: "1234" }), 422, "invalid");
    err(await api.put(`/staff/${uuid()}`, R.owner, { name: "K", username: "kkkk", role: "kitchen", pin: "1234" }), 422, "invalid");
    const o = await api.post("/orders", R.cashier, { id: uuid(), type: "counter", items: [{ id: uuid(), productId: p.id, qty: 2 }] });
    ok(o, 201); assert.equal(o.body.total, p.price * 2);
    const paid = await pay(R.cashier, o.body.id, { method: "cash", amount: p.price * 2 });
    ok(paid, 201); assert.equal(paid.body.status, "paid");
  });

  it("concurrency: parallel replays and races never double-charge or duplicate", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    // 6 parallel replays of the same payment
    const same = { id: uuid(), method: "mpesa", amount: 6000, reference: "P" };
    const rs = await Promise.all(Array.from({ length: 6 }, () => api.post(`/orders/${o.id}/payments`, A.cashier, same)));
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 201]);
    assert.equal((await api.get(`/orders/${o.id}`, A.cashier)).body.payments.length, 1);
    // 6 parallel DIFFERENT full payments (a double-tap storm): exactly one wins
    const o2 = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    const rs2 = await Promise.all(Array.from({ length: 6 }, (_, i) => pay(A.cashier, o2.id, { method: "mpesa", amount: 6000, reference: `S${i}` })));
    assert.equal(rs2.filter((r) => r.status === 201).length, 1); assert.ok(rs2.filter((r) => r.status !== 201).every((r) => r.status === 409));
    const final = (await api.get(`/orders/${o2.id}`, A.cashier)).body;
    assert.equal(final.payments.length, 1); assert.equal(final.paid, 6000);
    // parallel order creation with the same id
    const id = uuid();
    const cs = await Promise.all(Array.from({ length: 5 }, () => api.post("/orders", A.waiter, { id, type: "takeaway", items: [] })));
    assert.deepEqual(cs.map((r) => r.status).sort(), [200, 200, 200, 200, 201]);
    assert.equal(new Set(cs.map((r) => r.body.number)).size, 1);
    // distinct orders get distinct consecutive numbers; parallel payments get distinct consecutive receipt numbers
    const many = await Promise.all(Array.from({ length: 8 }, () => newOrder(api, A, A.waiter, [item(A, "Soda")], { type: "takeaway", tableId: undefined })));
    const nums = many.map((m) => m.number).sort((a, b) => a - b);
    assert.deepEqual(nums, Array.from({ length: 8 }, (_, i) => nums[0] + i));
    const paidAll = await Promise.all(many.map((m) => pay(A.cashier, m.id, { method: "cash", amount: 1500 })));
    const rn = paidAll.map((p) => p.body.receiptNo).sort((a, b) => a - b);
    assert.deepEqual(rn, Array.from({ length: 8 }, (_, i) => rn[0] + i));
  });
});

describe("catalog, business settings, reports", () => {
  it("catalog upsert/archive: events, cascades, referenced products stay on old orders", async () => {
    const t = await tenant(api, "restaurant", "Cat Co");
    const cid = uuid(), pid = uuid();
    ok(await api.put(`/categories/${cid}`, t.manager, { name: "Desserts", sort: 5 }), 201);
    const c2 = await api.put(`/categories/${cid}`, t.manager, { name: "Dessert", sort: 6 }); ok(c2); assert.equal(c2.body.name, "Dessert");
    ok(await api.put(`/products/${pid}`, t.manager, { categoryId: cid, name: "Keki", price: 2000, needsPrep: false }), 201);
    err(await api.put(`/products/${uuid()}`, t.manager, { categoryId: uuid(), name: "x", price: 1 }), 422, "invalid");
    err(await api.put(`/products/${uuid()}`, t.manager, { categoryId: cid, name: "x", price: -1 }), 400, "invalid");
    const o = await newOrder(api, t, t.waiter, [{ id: uuid(), productId: pid, qty: 1 }]);
    ok(await api.del(`/categories/${cid}`, t.manager));        // archives the category and its products
    const snap = (await api.get("/snapshot", t.owner)).body;
    assert.ok(!snap.categories.some((c: any) => c.id === cid)); assert.ok(!snap.products.some((p: any) => p.id === pid));
    err(await api.post(`/orders/${o.id}/items`, t.waiter, { items: [{ id: uuid(), productId: pid, qty: 1 }] }), 422, "invalid");
    assert.equal((await api.get(`/orders/${o.id}`, t.waiter)).body.items[0].name, "Keki");   // history keeps its snapshot
    const evs = (await api.get("/events?since=0&format=json", t.owner)).body.events as any[];
    assert.ok(evs.some((e) => e.type === "product.deleted" && e.id === pid && e.data === null));
    assert.ok(evs.some((e) => e.type === "category.deleted" && e.id === cid));
    // un-archive via PUT
    ok(await api.put(`/categories/${cid}`, t.manager, { name: "Dessert" }));
    err(await api.del(`/products/${uuid()}`, t.manager), 404, "not_found");
    // tables
    const tid = uuid();
    ok(await api.put(`/tables/${tid}`, t.manager, { name: "Z9", seats: 4, zone: "Roof" }), 201);
    ok(await api.del(`/tables/${tid}`, t.manager));
    assert.ok(!(await api.get("/snapshot", t.owner)).body.tables.some((x: any) => x.id === tid));
  });

  it("PATCH /business updates profile fields and clears them with null/empty", async () => {
    const t = await tenant(api, "restaurant", "Profile Co");
    const r = await api.patch("/business", t.manager, { tin: "111-222-333", vrn: "40-000000-X", address: "Mikocheni", phone: "+255700000000", receiptFooter: "Asante!" });
    ok(r); assert.equal(r.body.tin, "111-222-333"); assert.equal(r.body.receiptFooter, "Asante!");
    const o = await newOrder(api, t, t.waiter, [item(t, "Soda")]);
    await pay(t.cashier, o.id, { method: "cash", amount: 1500 });
    const rc = (await api.get(`/orders/${o.id}/receipt`, t.cashier)).body;
    assert.equal(rc.business.tin, "111-222-333"); assert.equal(rc.business.receiptFooter, "Asante!");
    const c = await api.patch("/business", t.owner, { tin: null, phone: "" }); ok(c);
    assert.equal(c.body.tin, undefined); assert.equal(c.body.phone, undefined); assert.equal(c.body.address, "Mikocheni");
    assert.equal(c.body.code, t.code); assert.equal(c.body.vertical, "restaurant");   // immutable here
  });

  it("reports/summary: gross, VAT, net, byMethod (change netted from cash), byDay, topProducts, byStaff; paid orders only", async () => {
    const t = await tenant(api, "restaurant", "Report Co");
    const o1 = await newOrder(api, t, t.waiter, [item(t, "Chips Kuku"), item(t, "Soda", 2), item(t, "Pilau")]);          // 17000
    await pay(t.cashier, o1.id, { method: "cash", amount: 10000 }); await pay(t.cashier, o1.id, { method: "mpesa", amount: 7000, reference: "M" });
    const o2 = await newOrder(api, t, t.waiter2, [item(t, "Mishkaki")], { type: "takeaway", tableId: undefined });        // 5000, cash 6000 -> change 1000
    await pay(t.cashier, o2.id, { method: "cash", amount: 6000 });
    const o3 = await newOrder(api, t, t.waiter, [item(t, "Samaki Choma")]);                                              // open: ignored
    const o4 = await newOrder(api, t, t.waiter, [item(t, "Samaki Choma")]); await api.post(`/orders/${o4.id}/void`, t.manager, {});  // void: ignored
    void o3;
    const s = (await api.get("/reports/summary", t.manager)).body;
    assert.equal(s.orders, 2); assert.equal(s.gross, 22000); assert.equal(s.vat, vatOf(17000, 18) + vatOf(5000, 18)); assert.equal(s.net, 22000 - s.vat);
    assert.deepEqual(s.byMethod, { cash: 15000, mpesa: 7000 }); assert.deepEqual(s.payments, { cash: 2, mpesa: 1 });
    assert.deepEqual(s.byDay[0].byMethod, s.byMethod); assert.deepEqual(s.unfinished, {});
    ok(await pay(t.cashier, o3.id, { method: "card", amount: 1000, reference: "C" }), 201);                              // part-paid: received, not yet a sale
    const part = (await api.get("/reports/summary", t.manager)).body;
    assert.deepEqual(part.unfinished, { card: 1000 }); assert.deepEqual(part.byMethod, s.byMethod); assert.equal(part.gross, s.gross);
    assert.equal(Object.values(s.byMethod as Record<string, number>).reduce((a, b) => a + b, 0), s.gross);
    assert.equal(s.byDay.length, 1); assert.match(s.byDay[0].date, /^\d{4}-\d{2}-\d{2}$/); assert.equal(s.byDay[0].gross, 22000); assert.equal(s.byDay[0].orders, 2);
    assert.equal(s.topProducts[0].name, "Chips Kuku");
    assert.ok(s.topProducts.length <= 10); assert.equal(s.topProducts.find((p: any) => p.name === "Soda").qty, 2);
    assert.equal(s.topProducts.find((p: any) => p.name === "Soda").amount, 3000);
    assert.equal(s.topProducts.some((p: any) => p.name === "Samaki Choma"), false);
    assert.deepEqual(s.byStaff.map((x: any) => [x.name, x.orders, x.gross]), [["waiter", 1, 17000], ["waiter2", 1, 5000]]);
    // explicit EAT-day range containing today, and ranges that exclude it
    const day = s.byDay[0].date as string;
    assert.equal((await api.get(`/reports/summary?from=${day}&to=${day}`, t.owner)).body.gross, 22000);
    assert.equal((await api.get(`/reports/summary?from=2020-01-01&to=2020-01-31`, t.owner)).body.orders, 0);
    err(await api.get("/reports/summary?from=2020-01-01&to=2020-06-30", t.owner), 422, "invalid");   // > 93 days
    err(await api.get("/reports/summary?from=garbage", t.owner), 422, "invalid");
    err(await api.get("/reports/summary?from=2020-02-31", t.owner), 422, "invalid");
  });

  it("order history list: newest first, filters, limit; waiters see only their own", async () => {
    const t = await tenant(api, "restaurant", "Hist Co");
    const a = await newOrder(api, t, t.waiter, [item(t, "Soda")]);
    const b = await newOrder(api, t, t.waiter2, [item(t, "Soda")]);
    await pay(t.cashier, b.id, { method: "cash", amount: 1500 });
    const all = (await api.get("/orders", t.manager)).body as any[];
    assert.deepEqual(all.map((o) => o.id), [b.id, a.id]);
    assert.deepEqual(((await api.get("/orders?status=paid", t.manager)).body as any[]).map((o) => o.id), [b.id]);
    assert.deepEqual(((await api.get("/orders?status=open,paid&limit=1", t.manager)).body as any[]).length, 1);
    assert.deepEqual(((await api.get("/orders", t.waiter)).body as any[]).map((o) => o.id), [a.id]);
    err(await api.get("/orders?status=bogus", t.manager), 422, "invalid");
    assert.equal(((await api.get(`/orders?from=${Date.now() + 100000}`, t.manager)).body as any[]).length, 0);
    ok(await api.get("/orders/" + b.id, t.waiter));    // by-id reads are business-scoped (the snapshot already exposes every open order to every role)
  });
});

describe("order discounts (SPEC §3, §5)", () => {
  const disc = (t: string, orderId: string, body: Record<string, unknown>) => api.post(`/orders/${orderId}/discount`, t, body);

  it("sets, replaces and clears a discount; totals, VAT and the event carry the discounted figures", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Chips Kuku"), item(A, "Pilau")], { type: "takeaway", tableId: undefined });   // 8000 + 6000
    assert.equal(o.subtotal, 14000); assert.equal(o.discount, 0); assert.equal(o.discountReason, undefined); assert.equal(o.total, 14000);   // defaults
    const t = await tenant(api, "restaurant", "Disc Co");
    await product(api, t, "D11800", 11800, false);
    const d = await newOrder(api, t, t.waiter, [item(t, "D11800")]);
    assert.equal(d.subtotal, 11800); assert.equal(d.total, 11800); assert.equal(d.vat, 1800);
    const since = (await api.get("/snapshot", t.owner)).body.seq;
    const r = await disc(t.cashier, d.id, { amount: 1800, reason: "Loyal customer" });
    ok(r);
    assert.equal(r.body.subtotal, 11800); assert.equal(r.body.discount, 1800); assert.equal(r.body.discountReason, "Loyal customer");
    assert.equal(r.body.total, 10000); assert.equal(r.body.vat, 1525); assert.equal(r.body.status, "open");
    const ev = (await api.get(`/events?since=${since}&format=json`, t.owner)).body.events.filter((e: any) => e.id === d.id);
    assert.equal(ev.length, 1); assert.equal(ev[0].action, "discount"); assert.equal(ev[0].data.total, 10000); assert.equal(ev[0].data.discount, 1800);
    // same amount + reason again: no-op, no new event
    ok(await disc(t.cashier, d.id, { amount: 1800, reason: "Loyal customer" }));
    assert.equal((await api.get(`/events?since=${since}&format=json`, t.owner)).body.events.filter((e: any) => e.id === d.id).length, 1);
    // replace (manager), then clear with 0 -> reason gone too
    const r2 = await disc(t.manager, d.id, { amount: 800 }); ok(r2);
    assert.equal(r2.body.discount, 800); assert.equal(r2.body.discountReason, undefined); assert.equal(r2.body.total, 11000);
    const r3 = await disc(t.owner, d.id, { amount: 0, reason: "ignored" }); ok(r3);
    assert.equal(r3.body.discount, 0); assert.equal(r3.body.discountReason, undefined); assert.equal(r3.body.total, 11800);
    // snapshot and list views expose the same fields
    ok(await disc(t.cashier, d.id, { amount: 1800 }));
    const snapO = (await api.get("/snapshot", t.owner)).body.orders.find((x: any) => x.id === d.id);
    assert.equal(snapO.discount, 1800); assert.equal(snapO.subtotal, 11800); assert.equal(snapO.total, 10000);
    assert.equal((await api.get("/orders", t.manager)).body.find((x: any) => x.id === d.id).total, 10000);
  });

  it("validation: int >= 0, reason <= 100 chars, 422 above subtotal, 403 for waiter/kitchen, 404 across tenants", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);     // 6000
    err(await disc(A.cashier, o.id, { amount: 6001 }), 422, "invalid");
    ok(await disc(A.cashier, o.id, { amount: 6000 }));                  // whole subtotal is allowed (total 0)
    assert.equal((await api.get(`/orders/${o.id}`, A.cashier)).body.total, 0);
    err(await disc(A.cashier, o.id, { amount: -1 }), 400, "invalid");
    err(await disc(A.cashier, o.id, { amount: 10.5 }), 400, "invalid");
    err(await disc(A.cashier, o.id, {}), 400, "invalid");
    err(await disc(A.cashier, o.id, { amount: 100, reason: "x".repeat(101) }), 400, "invalid");
    err(await disc(A.waiter, o.id, { amount: 100 }), 403, "forbidden");
    err(await disc(A.kitchen, o.id, { amount: 100 }), 403, "forbidden");
    err(await disc(B.cashier, o.id, { amount: 100 }), 404, "not_found");
    err(await disc(A.cashier, uuid(), { amount: 100 }), 404, "not_found");
    // a fully discounted order cannot be paid (nothing to pay) until the discount is reduced
    err(await pay(A.cashier, o.id, { method: "cash", amount: 100 }), 409, "empty_order");
    ok(await disc(A.cashier, o.id, { amount: 1000 }));
    ok(await pay(A.cashier, o.id, { method: "cash", amount: 5000 }), 201);
  });

  it("item changes clamp the discount to the subtotal; the reason is dropped only when the discount reaches 0", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Chips Kuku"), item(A, "Soda")]);   // 8000 + 1500
    ok(await disc(A.cashier, o.id, { amount: 2000, reason: "Promo" }));
    const [chips, soda] = o.items;
    const v1 = (await api.patch(`/orders/${o.id}/items/${chips.id}`, A.waiter, { voided: true })).body;   // subtotal 1500 < 2000
    assert.equal(v1.subtotal, 1500); assert.equal(v1.discount, 1500); assert.equal(v1.discountReason, "Promo"); assert.equal(v1.total, 0);
    const more = (await api.post(`/orders/${o.id}/items`, A.waiter, { items: [item(A, "Pilau")] })).body;    // adding items never restores the clamped part
    assert.equal(more.subtotal, 7500); assert.equal(more.discount, 1500); assert.equal(more.total, 6000);
    const v2 = (await api.patch(`/orders/${o.id}/items/${soda.id}`, A.waiter, { qty: 2 })).body;
    assert.equal(v2.subtotal, 9000); assert.equal(v2.discount, 1500); assert.equal(v2.total, 7500);
    // void everything: discount 0 and reason cleared
    for (const i of more.items.filter((i: any) => !i.voided)) ok(await api.patch(`/orders/${o.id}/items/${i.id}`, A.waiter, { voided: true }));
    const empty = (await api.get(`/orders/${o.id}`, A.cashier)).body;
    assert.equal(empty.subtotal, 0); assert.equal(empty.discount, 0); assert.equal(empty.discountReason, undefined); assert.equal(empty.total, 0);
  });

  it("payments use the discounted total: non-cash overpay, paid when paid >= total, change; locked after the first payment and when closed", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Chips Kuku"), item(A, "Soda", 2)]);   // 11000
    ok(await disc(A.cashier, o.id, { amount: 1000, reason: "Staff" }));
    err(await pay(A.cashier, o.id, { method: "mpesa", amount: 10001, reference: "X" }), 409, "overpay");   // balance is 10000, not 11000
    const p1 = await pay(A.cashier, o.id, { method: "mpesa", amount: 4000, reference: "M1" }); ok(p1, 201);
    assert.equal(p1.body.status, "open"); assert.equal(p1.body.total, 10000); assert.equal(p1.body.discount, 1000);
    err(await disc(A.cashier, o.id, { amount: 500 }), 409, "has_payments");
    err(await disc(A.manager, o.id, { amount: 0 }), 409, "has_payments");
    err(await pay(A.cashier, o.id, { method: "card", amount: 6001 }), 409, "overpay");
    const p2 = await pay(A.cashier, o.id, { method: "cash", amount: 7000 }); ok(p2, 201);   // cash may exceed: change 1000
    assert.equal(p2.body.status, "paid"); assert.equal(p2.body.paid, 11000); assert.equal(p2.body.total, 10000); assert.equal(p2.body.vat, vatOf(10000, 18));
    err(await disc(A.owner, o.id, { amount: 0 }), 409, "order_closed");
    const rc = (await api.get(`/orders/${o.id}/receipt`, A.cashier)).body;
    assert.equal(rc.subtotal, 11000); assert.equal(rc.discount, 1000); assert.equal(rc.discountReason, "Staff");
    assert.equal(rc.total, 10000); assert.equal(rc.vat, vatOf(10000, 18)); assert.equal(rc.net, 10000 - rc.vat); assert.equal(rc.change, 1000);
    assert.equal(rc.lines.reduce((n: number, l: any) => n + l.lineTotal, 0), rc.subtotal);
    // receipts without a discount say so explicitly (clients show the rows only when discount > 0)
    const plain = await newOrder(api, A, A.waiter, [item(A, "Soda")]);
    await pay(A.cashier, plain.id, { method: "cash", amount: 1500 });
    const rp = (await api.get(`/orders/${plain.id}/receipt`, A.cashier)).body;
    assert.equal(rp.subtotal, 1500); assert.equal(rp.discount, 0); assert.equal(rp.discountReason, undefined);
    // voided orders are closed for discounts too
    const v = await newOrder(api, A, A.waiter, [item(A, "Soda")]);
    ok(await api.post(`/orders/${v.id}/void`, A.manager, {}));
    err(await disc(A.cashier, v.id, { amount: 100 }), 409, "order_closed");
  });

  it("reports: gross is after discounts, discounts is their sum, byMethod still adds up to gross", async () => {
    const t = await tenant(api, "restaurant", "Disc Report Co");
    const o1 = await newOrder(api, t, t.waiter, [item(t, "Chips Kuku"), item(t, "Pilau")]);     // 14000 - 2000
    ok(await disc(t.cashier, o1.id, { amount: 2000, reason: "Promo" }));
    await pay(t.cashier, o1.id, { method: "cash", amount: 15000 });                                  // change 3000
    const o2 = await newOrder(api, t, t.waiter2, [item(t, "Mishkaki")], { type: "takeaway", tableId: undefined });   // 5000 - 500
    ok(await disc(t.manager, o2.id, { amount: 500 }));
    await pay(t.cashier, o2.id, { method: "mpesa", amount: 4500, reference: "M" });
    const o3 = await newOrder(api, t, t.waiter, [item(t, "Soda")]);                                 // open with a discount: ignored
    ok(await disc(t.cashier, o3.id, { amount: 300 }));
    const s = (await api.get("/reports/summary", t.manager)).body;
    assert.equal(s.orders, 2); assert.equal(s.gross, 12000 + 4500); assert.equal(s.discounts, 2500);
    assert.equal(s.vat, vatOf(12000, 18) + vatOf(4500, 18)); assert.equal(s.net, s.gross - s.vat);
    assert.deepEqual(s.byMethod, { cash: 12000, mpesa: 4500 });
    assert.equal(s.byDay[0].gross, 16500);
    assert.deepEqual(s.byStaff.map((x: any) => [x.name, x.gross]), [["waiter", 12000], ["waiter2", 4500]]);
    assert.equal((await api.get("/reports/summary?from=2020-01-01&to=2020-01-31", t.owner)).body.discounts, 0);
  });
});

describe("kitchen bell (business.kitchenScreen, owner only)", () => {
  it("only the owner switches it; the kitchen module goes; the waiter marks sent food served", async () => {
    assert.equal((await api.get("/me", A.owner)).body.business.kitchenScreen, true);
    err(await api.patch("/business", A.manager, { kitchenScreen: false }), 403, "forbidden");
    try {
      const r = await api.patch("/business", A.owner, { kitchenScreen: false });
      ok(r);
      assert.equal(r.body.kitchenScreen, false);
      assert.ok(!r.body.modules.includes("kitchen"));
      assert.ok(r.body.modules.includes("waiter") && r.body.modules.includes("counter"));
      assert.equal((await api.get("/snapshot", A.waiter)).body.business.kitchenScreen, false);
      const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
      ok(await api.post(`/orders/${o.id}/send`, A.waiter, {}));
      const iid = o.items[0].id;
      err(await api.post(`/orders/${o.id}/items/${iid}/status`, A.kitchen, { status: "preparing" }), 409, "kitchen_screen_off");
      ok(await api.post(`/orders/${o.id}/items/${iid}/status`, A.waiter, { status: "served" }));
      assert.equal((await api.get(`/orders/${o.id}`, A.owner)).body.items.find((i: any) => i.id === iid).status, "served");
    } finally {
      ok(await api.patch("/business", A.owner, { kitchenScreen: true }));
    }
    assert.ok((await api.get("/me", A.owner)).body.business.modules.includes("kitchen"));
  });
});

describe("cashier adds items during payment", () => {
  it("a billed order takes a drink: it reopens, the drink is served at once, and the rest can be paid; a paid order takes nothing", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    ok(await api.post(`/orders/${o.id}/send`, A.waiter, {}));
    ok(await api.post(`/orders/${o.id}/bill`, A.waiter));
    const before = (await api.get(`/orders/${o.id}`, A.owner)).body.total;
    const r = await api.post(`/orders/${o.id}/items`, A.cashier, { items: [item(A, "Soda")] });
    ok(r, 201);
    assert.equal(r.body.status, "open");
    ok(await api.post(`/orders/${o.id}/send`, A.cashier, {}));
    const soda = r.body.items.find((i: any) => i.name === "Soda");
    assert.equal((await api.get(`/orders/${o.id}`, A.owner)).body.items.find((i: any) => i.id === soda.id).status, "served");
    const after = (await api.get(`/orders/${o.id}`, A.owner)).body.total;
    assert.ok(after > before);
    const done = await pay(A.cashier, o.id, { method: "cash", amount: after });
    ok(done, 201); assert.equal(done.body.status, "paid");
    err(await api.post(`/orders/${o.id}/items`, A.cashier, { items: [item(A, "Soda")] }), 409, "order_closed");
  });
});

describe("cashier add-and-send (one tap = one line, sent at once)", () => {
  it("sends only the new line, leaves the waiter's unsent draft alone, and a repeated request adds nothing", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    ok(await api.post(`/orders/${o.id}/send`, A.waiter, {}));
    ok(await api.post(`/orders/${o.id}/bill`, A.waiter));
    const waiterDraft = item(A, "Chips Kuku");
    ok(await api.post(`/orders/${o.id}/items`, A.waiter, { items: [waiterDraft] }), 201);
    const drink = item(A, "Soda");
    const r = await api.post(`/orders/${o.id}/items`, A.cashier, { items: [drink], send: true });
    ok(r, 201);
    assert.equal(r.body.status, "open");
    const status = (body: any, id: string) => body.items.find((i: any) => i.id === id).status;
    assert.equal(status(r.body, drink.id), "served");
    assert.equal(status(r.body, waiterDraft.id), "draft");
    const again = await api.post(`/orders/${o.id}/items`, A.cashier, { items: [drink], send: true });
    ok(again, 200);
    assert.equal(again.body.items.filter((i: any) => i.id === drink.id).length, 1);
    assert.equal(again.body.total, r.body.total);
  });
});

describe("items typed at the till (custom name and price)", () => {
  it("a waiter's typed line is priced as typed, goes to the kitchen when sent, and repeats add nothing", async () => {
    const id = uuid();
    const r = await api.post("/orders", A.waiter, { id, type: "dine_in", tableId: A.tableId, items: [{ id: uuid(), custom: { name: "Juice special", price: 3000 }, qty: 2 }] });
    ok(r, 201);
    const line = r.body.items[0];
    assert.equal(line.productId, null);
    assert.equal(line.name, "Juice special");
    assert.equal(line.unitPrice, 3000);
    assert.equal(line.status, "draft");
    assert.equal(r.body.total, 6000);   // the typed price x qty, the same as a catalogue line
    assert.equal(r.body.subtotal, 6000);
    // added during service and sent at once: the kitchen gets it
    const extra = { id: uuid(), custom: { name: "Chef's bread", price: 1500 }, qty: 1 };
    const added = await api.post(`/orders/${id}/items`, A.waiter, { items: [extra], send: true });
    ok(added, 201);
    assert.equal(added.body.items.find((i: any) => i.id === extra.id).status, "new");
    const again = await api.post(`/orders/${id}/items`, A.waiter, { items: [extra], send: true });
    ok(again, 200);
    assert.equal(again.body.items.filter((i: any) => i.id === extra.id).length, 1);
    assert.equal(again.body.subtotal, 7500);
    // validation: exactly one of productId or custom; a name and a positive whole price
    for (const bad of [
      { id: uuid(), productId: A.product.Pilau.id, custom: { name: "x", price: 1 }, qty: 1 },
      { id: uuid(), qty: 1 },
      { id: uuid(), custom: { name: "", price: 1000 }, qty: 1 },
      { id: uuid(), custom: { name: "x", price: 0 }, qty: 1 },
      { id: uuid(), custom: { name: "x", price: 12.5 }, qty: 1 },
    ]) err(await api.post(`/orders/${id}/items`, A.waiter, { items: [bad] }), 400, "invalid");
  });
});

describe("payment channels (business.paymentMethods)", () => {
  const ALL = ["cash", "mpesa", "tigopesa", "airtelmoney", "halopesa", "card"];
  it("defaults to all six; PATCH validates, normalises order, emits business.upserted; managers only", async () => {
    assert.deepEqual((await api.get("/me", A.owner)).body.business.paymentMethods, ALL);
    for (const bad of [[], ["cash", "cash"], ["bitcoin"], "cash", [...ALL, "cash"]])
      err(await api.patch("/business", A.owner, { paymentMethods: bad }), 400, "invalid");
    err(await api.patch("/business", A.cashier, { paymentMethods: ["cash"] }), 403, "forbidden");
    const since = (await api.get("/snapshot", A.owner)).body.seq;
    const r = await api.patch("/business", A.manager, { paymentMethods: ["mpesa", "cash"] });
    ok(r); assert.deepEqual(r.body.paymentMethods, ["cash", "mpesa"]);
    assert.deepEqual((await api.get("/snapshot", A.waiter)).body.business.paymentMethods, ["cash", "mpesa"]);
    const ev = (await api.get(`/events?since=${since}&format=json`, A.cashier)).body.events.find((e: any) => e.type === "business.upserted");
    assert.deepEqual(ev.data.paymentMethods, ["cash", "mpesa"]);
    // other fields untouched, other tenant unaffected
    assert.equal(r.body.vatRatePercent, 18);
    assert.deepEqual((await api.get("/me", B.owner)).body.business.paymentMethods, ALL);
  });

  it("disabled method → 409 method_disabled (nothing recorded); enabled still works; replay of an old payment still succeeds", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
    err(await pay(A.cashier, o.id, { method: "card", amount: 1000 }), 409, "method_disabled");
    assert.equal((await api.get(`/orders/${o.id}`, A.owner)).body.payments.length, 0);
    const pid = uuid();
    ok(await api.post(`/orders/${o.id}/payments`, A.cashier, { id: pid, method: "mpesa", amount: 1000, reference: "QX1" }), 201);
    ok(await api.patch("/business", A.owner, { paymentMethods: ["cash"] }));
    const replay = await api.post(`/orders/${o.id}/payments`, A.cashier, { id: pid, method: "mpesa", amount: 1000, reference: "QX1" });
    ok(replay); assert.equal(replay.body.paid, 1000);
    err(await pay(A.cashier, o.id, { method: "mpesa", amount: 1000 }), 409, "method_disabled");
    // existing payment keeps showing its method; cash closes the order
    const done = await pay(A.cashier, o.id, { method: "cash", amount: 5000 });
    ok(done, 201); assert.equal(done.body.status, "paid");
    assert.deepEqual(done.body.payments.map((p: any) => p.method), ["mpesa", "cash"]);
    assert.deepEqual((await api.get(`/orders/${o.id}/receipt`, A.owner)).body.payments.map((p: any) => p.method), ["mpesa", "cash"]);
    // tenant B is not restricted by A's setting
    const ob = await newOrder(api, B, B.waiter, [item(B, "Soda")]);
    ok(await pay(B.cashier, ob.id, { method: "card", amount: 1500 }), 201);
    ok(await api.patch("/business", A.owner, { paymentMethods: ALL }));
  });

  it("a business renames a method and adds its own: offered, paid with, named on the receipt and in the reports, kept after removal", async () => {
    const url = (id: string) => `/business/payment-methods/${id}`, find = (b: any, id: string) => b.payMethods.find((m: any) => m.id === id);
    const lipa = uuid(), day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
    // who may, and what is refused
    err(await api.put(url(lipa), A.cashier, { name: "CRDB Lipa" }), 403, "forbidden");
    err(await api.put(url("bitcoin"), A.owner, { name: "Bitcoin" }), 400, "invalid");
    err(await api.put(url(lipa), A.owner, { name: "  " }), 422, "invalid");
    err(await api.put(url(lipa), A.owner, { name: "x".repeat(41) }), 400, "invalid");
    err(await api.put(url(lipa), A.owner, { name: "m-pesa" }), 409, "name_taken");
    // add; the same request again changes nothing
    const since = (await api.get("/snapshot", A.owner)).body.seq;
    const made = await api.put(url(lipa), A.manager, { name: "CRDB Lipa" });
    ok(made, 201); assert.deepEqual(find(made.body, lipa), { id: lipa, name: "CRDB Lipa", needsRef: true, on: true });
    assert.deepEqual(made.body.paymentMethods, [...ALL, lipa]);
    const again = await api.put(url(lipa), A.manager, { name: "CRDB Lipa" });
    ok(again); assert.equal(again.body.payMethods.length, 7);
    const ev = (await api.get(`/events?since=${since}&format=json`, A.cashier)).body.events.find((e: any) => e.type === "business.upserted");
    assert.equal(find(ev.data, lipa).name, "CRDB Lipa");
    // rename a standard one, and back; one field at a time leaves the rest alone
    ok(await api.put(url("tigopesa"), A.owner, { name: "Mixx" }));
    const plain = await api.put(url("tigopesa"), A.owner, { needsRef: false });
    ok(plain); assert.deepEqual(find(plain.body, "tigopesa"), { id: "tigopesa", name: "Mixx", needsRef: false, on: true });
    err(await api.put(url(lipa), A.owner, { name: "MIXX" }), 409, "name_taken");
    const back = await api.put(url("tigopesa"), A.owner, { name: "", needsRef: true });
    ok(back); assert.deepEqual(find(back.body, "tigopesa"), { id: "tigopesa", needsRef: true, on: true });
    const cash = await api.put(url("cash"), A.owner, { needsRef: true });
    ok(cash); assert.equal(find(cash.body, "cash").needsRef, false);
    // take money with it: no change is given, and another business does not know it
    const o = await newOrder(api, A, A.waiter, [item(A, "Soda")]);
    err(await pay(A.cashier, o.id, { method: lipa, amount: 9000, reference: "C1" }), 409, "overpay");
    ok(await pay(A.cashier, o.id, { method: lipa, amount: 1500, reference: "C1" }), 201);
    const ob = await newOrder(api, B, B.waiter, [item(B, "Soda")]);
    err(await pay(B.cashier, ob.id, { method: lipa, amount: 1500 }), 409, "method_disabled");
    err(await api.patch("/business", B.owner, { paymentMethods: ["cash", lipa] }), 400, "invalid");
    // removed: off the till, but its past stays readable
    ok(await api.del(url(lipa), A.owner)); ok(await api.del(url(lipa), A.owner));
    const gone = (await api.get("/me", A.owner)).body.business;
    assert.deepEqual(gone.paymentMethods, ALL); assert.equal(find(gone, lipa).removed, true); assert.equal(find(gone, lipa).name, "CRDB Lipa");
    err(await api.patch("/business", A.owner, { paymentMethods: ["cash", lipa] }), 400, "invalid");
    const o2 = await newOrder(api, A, A.waiter, [item(A, "Soda")]);
    err(await pay(A.cashier, o2.id, { method: lipa, amount: 1500 }), 409, "method_disabled");
    assert.equal((await api.get(`/orders/${o.id}/receipt`, A.owner)).body.payments[0].methodName, "CRDB Lipa");
    assert.deepEqual((await api.get(`/orders?method=${lipa}`, A.owner)).body.map((x: any) => x.id), [o.id]);
    assert.equal((await api.get(`/reports/summary?from=${day}&to=${day}`, A.owner)).body.byMethod[lipa], 1500);
    // an Android app from before 0.5.0 skips an order it cannot read, so it is told "card"; everyone else gets the method itself
    const seen = async (ua: string, path: string) => { const r = await fetch(`${srv.base}/api/v1${path}`, { headers: { authorization: `Bearer ${A.cashier}`, "user-agent": ua }, signal: AbortSignal.timeout(20_000) }); assert.equal(r.status, 200); return r; };
    for (const path of ["/snapshot", `/orders/${o.id}`, `/orders/${o.id}/receipt`, `/events?since=${since}&format=json`]) {
      const old = await (await seen("okhttp/5.1.0", path)).text(), now = await (await seen("DELVE-POS/0.5.0", path)).text();
      assert.ok(old.includes('"method":"card"') && !old.includes(`"method":"${lipa}"`), path); assert.ok(now.includes(`"method":"${lipa}"`), path);
    }
    for (const [ua, method] of [["okhttp/5.1.0", "card"], ["DELVE-POS/0.5.0", lipa]]) {
      const reader = (await seen(ua, `/events?since=${since}`)).body!.getReader(), dec = new TextDecoder(); let got = "";
      while (!got.includes('"status":"paid"') || !got.endsWith("\n\n")) { const { value, done } = await reader.read(); if (done) break; got += dec.decode(value); }
      await reader.cancel(); assert.ok(got.includes(`"method":"${method}"`), ua);
    }
    // a form or a switch from before it was removed does not bring it back; adding it again does, as the same method
    err(await api.put(url(lipa), A.owner, { name: "CRDB", needsRef: true }), 409, "method_removed"); err(await api.put(url(lipa), A.owner, { on: true }), 409, "method_removed");
    ok(await api.put(url(lipa), A.owner, { name: "CRDB Lipa", on: true }), 201);
    ok(await pay(A.cashier, o2.id, { method: lipa, amount: 1500 }), 201); ok(await api.del(url(lipa), A.owner));
    // its name is free again; standard ones are switched off, not removed; the last one stays on
    const next = uuid();
    ok(await api.put(url(next), A.owner, { name: "CRDB Lipa" }), 201); ok(await api.del(url(next), A.owner));
    err(await api.del(url("card"), A.owner), 409, "standard_method"); err(await api.del(url(uuid()), A.owner), 404, "not_found");
    ok(await api.patch("/business", A.owner, { paymentMethods: ["cash"] }));
    err(await api.put(url("cash"), A.owner, { on: false }), 409, "last_method");
    const all = await api.patch("/business", A.owner, { paymentMethods: ALL });
    ok(all); assert.deepEqual(all.body.paymentMethods, ALL);
  });

  it("GET /orders?method= lists orders having a payment by that method, per tenant; invalid id → 422", async () => {
    const o = await newOrder(api, A, A.waiter, [item(A, "Soda")]);
    ok(await pay(A.cashier, o.id, { method: "halopesa", amount: 1500, reference: "HP9" }), 201);
    const r = await api.get("/orders?method=halopesa", A.owner);
    ok(r); assert.deepEqual(r.body.map((x: any) => x.id), [o.id]);
    assert.ok((await api.get("/orders?method=mpesa&status=paid", A.owner)).body.every((x: any) => x.payments.some((p: any) => p.method === "mpesa")));
    assert.ok(!(await api.get("/orders?method=cash", A.owner)).body.some((x: any) => x.id === o.id));
    assert.deepEqual((await api.get("/orders?method=halopesa", B.owner)).body, []);
    err(await api.get("/orders?method=bitcoin", A.owner), 422, "invalid");
  });
});
