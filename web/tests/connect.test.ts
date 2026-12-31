/* eslint-disable @typescript-eslint/no-explicit-any */
// Connect: a public page for guests, and the staff's answers. Most of this is about what a guest must never see or do.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanup, client, startServer, type Api, type Server } from "./harness.ts";
import { tenant, uuid, type Tenant } from "./fixtures.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant, T2 = "";
before(async () => {
  srv = await startServer("a", { TRUST_PROXY: "1" }); api = client(srv); A = await tenant(api, "restaurant", "Connect A"); B = await tenant(api, "restaurant", "Connect B");
  for (const t of [A, B]) assert.equal((await api.put("/connect", t.owner, { shop: true })).status, 200);
  T2 = (await api.get("/snapshot", A.owner)).body.tables.find((t: any) => t.id !== A.tableId).id;
}, { timeout: 300_000 });
after(() => cleanup(srv));

const guest = async (key: string | null, method: string, path = "", body?: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(`${srv.base}/api/v1/guest${path}`, { method, headers: { "x-forwarded-for": `10.77.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, ...(key ? { "x-delve-guest": key } : {}), ...(body ? { "content-type": "application/json" } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); return { status: r.status, body: text ? JSON.parse(text) : null, text };
};
const links = async (t = A) => (await api.get("/connect/links", t.owner)).body, code = (path: string) => path.split("#")[1];
const table = async (id = A.tableId) => code((await links()).tables.find((x: any) => x.id === id).path);
const open = async (link: string, headers = {}) => { const r = await guest(null, "POST", "/open", { link }, headers); assert.equal(r.status, 201, r.text); return r.body.token as string; };
const see = async (g: string) => { const r = await guest(g, "GET"); assert.equal(r.status, 200, r.text); return r.body; };
const chips = () => ({ productId: A.product["Chips Kuku"].id, unitPrice: A.product["Chips Kuku"].price }), order = (g: string, more: object = {}, qty = 2) => { const id = uuid(); return guest(g, "POST", "/order", { id, items: [{ ...chips(), qty }], ...more }).then((r) => ({ ...r, id })); };
const say = (g: string, text: string, id = uuid()) => guest(g, "POST", "/messages", { id, text }), view = async (who = A.waiter) => (await api.get("/chat", who)).body, thread = async (name: string) => (await view()).threads.find((t: any) => t.last?.text === name || t.name === name);
const bill = async (tableId = A.tableId) => { const id = uuid(); await api.post("/orders", A.waiter, { id, type: "dine_in", tableId, items: [{ id: uuid(), productId: chips().productId, qty: 1 }] }); await api.post(`/orders/${id}/send`, A.waiter, {}); return id; };

describe("connect: messages", () => {
  it("a guest asks, staff see it once, answer, and each side knows it was read", async () => {
    const g = await open(await table()), id = uuid(); assert.equal((await view()).unread, 0);   // opening a page disturbs nobody
    await say(g, "Is it spicy?", id); assert.equal((await say(g, "Is it spicy?", id)).status, 200);
    const t = await thread("Is it spicy?"); assert.deepEqual([t.kind, t.unread, t.tableId], ["table", 1, A.tableId]); assert.equal((await see(g)).messages[0].seen, false);
    await api.get(`/chat/${t.id}`, A.waiter); assert.equal((await see(g)).messages[0].seen, false);   // fetched, not looked at
    const r = await api.get(`/chat/${t.id}?read=1`, A.waiter); assert.equal(r.body.messages.length, 1); assert.equal((await see(g)).messages[0].seen, true);
    await api.post(`/chat/${t.id}/messages`, A.waiter, { id: uuid(), text: "No." }); const v = await see(g); assert.deepEqual([v.messages[1].from, v.messages[1].name, v.messages[1].text], ["staff", "waiter", "No."]);
    assert.equal((await api.get(`/chat/${t.id}`, A.waiter)).body.messages[1].seen, true); assert.equal((await view()).unread, 0);
  });
  it("staff rooms are for staff, the kitchen has no guests, and nobody reads another business", async () => {
    await api.post("/chat/kitchen/messages", A.waiter, { id: uuid(), text: "Any fish left?" }); const k = await view(A.kitchen); assert.deepEqual(k.threads.map((t: any) => t.id).sort(), ["kitchen", "team"]); assert.equal(k.unread, 1);
    await api.get("/chat/kitchen?read=1", A.kitchen); assert.equal((await view(A.kitchen)).unread, 0); assert.equal((await view(A.manager)).threads.find((t: any) => t.id === "kitchen").unread, 1); assert.equal((await view()).unread, 0);
    const g = await open(await table()); await say(g, "private"); const t = await thread("private");
    assert.equal((await api.get(`/chat/${t.id}`, A.kitchen)).status, 404); assert.equal((await api.get(`/chat/${t.id}`, B.owner)).status, 404); assert.equal((await api.post(`/chat/${t.id}/messages`, B.owner, { id: uuid(), text: "x" })).status, 404);
    assert.equal((await api.get("/chat/nothing", A.owner)).status, 404); assert.ok(!JSON.stringify((await api.get("/chat/team", B.owner)).body).includes("fish"));
    const ev = JSON.stringify((await api.get("/events?since=0&format=json", A.owner)).body); assert.ok(ev.includes('"chat.upserted"') && !ev.includes("private") && !ev.includes("Any fish left"));   // events and webhooks carry no words
  });
});

describe("connect: orders", () => {
  it("nothing is cooked or billed before staff accept; accepting twice makes one order", async () => {
    const g = await open(await table()), before = (await api.get("/orders?limit=200", A.owner)).body.length, d = await order(g, { items: [{ ...chips(), qty: 2, note: "no chilli" }] });
    assert.equal(d.status, 200, d.text); assert.equal((await guest(g, "POST", "/order", { id: d.id, items: [{ ...chips(), qty: 2 }] })).status, 200); assert.equal((await order(g)).body.error, "draft_waiting");
    assert.equal((await api.get("/orders?limit=200", A.owner)).body.length, before); assert.equal((await see(g)).order, undefined);
    const t = (await view()).threads.find((x: any) => x.draft?.id === d.id), newId = uuid(), go = (who: string) => api.post(`/chat/${t.id}/accept`, who, { draftId: d.id, newId });
    assert.equal((await go(A.kitchen)).status, 403);
    const l = await Promise.all([go(A.waiter), go(A.waiter), go(A.waiter)]); assert.deepEqual(l.map((r) => r.status).sort(), [200, 200, 201]);
    const o = (await api.get(`/orders/${newId}`, A.owner)).body; assert.deepEqual([o.type, o.tableId, o.items.length, o.items[0].status, o.items[0].note, o.staffName], ["dine_in", A.tableId, 1, "new", "no chilli", "waiter"]);
    const v = await see(g); assert.deepEqual([v.order.number, v.order.step, v.order.total, v.draft], [o.number, "cooking", o.total, undefined]); assert.equal((await api.post(`/chat/${t.id}/accept`, A.cashier, { draftId: d.id, newId: uuid() })).body.error, "draft_gone");
    // Then something more on the same bill, and the bill.
    const e = await order(g, {}, 1); await api.post(`/chat/${t.id}/accept`, A.cashier, { draftId: e.id, orderId: newId }); assert.equal((await see(g)).order.items.length, 2);
    await guest(g, "POST", "/bill", { id: uuid() }); assert.equal((await api.get(`/orders/${newId}`, A.owner)).body.status, "billing");
    await api.post(`/orders/${newId}/payments`, A.cashier, { id: uuid(), method: "cash", amount: 1_000_000 }); assert.deepEqual([(await see(g)).order.status, (await see(g)).order.paid], ["paid", o.total + chips().unitPrice]); assert.equal((await order(g)).body.error, "order_closed");
  });
  it("checks prices, stock and amounts itself; staff may decline with a reason", async () => {
    const g = await open(await table()); for (const [b, e] of [[{ items: [{ ...chips(), qty: 1, unitPrice: 1 }] }, "price_changed"], [{ items: [{ ...chips(), qty: 99 }] }, "invalid"], [{ items: [] }, "invalid"], [{ items: [{ productId: B.product.Soda.id, unitPrice: B.product.Soda.price, qty: 1 }] }, "invalid"]] as const) assert.equal((await order(g, b)).body.error, e);
    const d = await order(g), t = (await view()).threads.find((x: any) => x.draft?.id === d.id); await api.post(`/chat/${t.id}/decline`, A.waiter, { draftId: d.id, text: "Kitchen is closing" });
    const v = await see(g); assert.deepEqual([v.draft, v.order, v.messages.at(-1).kind, v.messages.at(-1).text], [undefined, undefined, "declined", "Kitchen is closing"]); assert.equal((await order(g)).status, 200);
  });
  it("a price that changed after the guest sent it stops the acceptance, and nothing is half made", async () => {
    const g = await open(await table()), d = await order(g), t = (await view()).threads.find((x: any) => x.draft?.id === d.id), p = A.product["Chips Kuku"], cat = (await api.get("/snapshot", A.owner)).body.products.find((x: any) => x.id === p.id).categoryId, set = (price: number) => api.put(`/products/${p.id}`, A.owner, { categoryId: cat, name: "Chips Kuku", price, needsPrep: true, available: true }), newId = uuid();
    await set(p.price + 500); assert.equal((await api.post(`/chat/${t.id}/accept`, A.waiter, { draftId: d.id, newId })).body.error, "price_changed"); assert.equal((await api.get(`/orders/${newId}`, A.owner)).status, 404); assert.equal((await see(g)).draft.id, d.id); await set(p.price);
  });
  it("order ahead needs a name and phone, becomes a takeaway, and can be switched off", async () => {
    const s = code((await links()).shop), g = await open(s); assert.equal((await order(g)).status, 422);
    const d = await order(g, { name: "Rashid", phone: "0754 000 111" }), t = (await view()).threads.find((x: any) => x.draft?.id === d.id), newId = uuid(); assert.deepEqual([t.name, t.phone, t.kind], ["Rashid", "0754 000 111", "shop"]);
    await api.post(`/chat/${t.id}/accept`, A.cashier, { draftId: d.id, newId }); const o = (await api.get(`/orders/${newId}`, A.owner)).body; assert.deepEqual([o.type, o.customerName, o.tableId], ["takeaway", "Rashid", undefined]);
    await api.post(`/orders/${newId}/promise`, A.cashier, { from: Date.now() + 600_000, to: Date.now() + 1_200_000 }); const v = await see(g); assert.ok(v.order.promise.to); assert.ok(!v.order.promise.by);
    await api.put("/connect", A.owner, { shop: false }); assert.equal((await guest(null, "POST", "/open", { link: s })).status, 401); await api.put("/connect", A.owner, { shop: true }); assert.equal(code((await links()).shop), s);
  });
});

describe("connect: what a guest never gets", () => {
  it("the bill of whoever sits or sat at the table, until staff show it", async () => {
    const mine = await bill(), other = await bill(T2), g = await open(await table()); await guest(g, "POST", "/bill", { id: uuid() });
    const v = await see(g); assert.equal(v.order, undefined); assert.equal((await api.get(`/orders/${mine}`, A.owner)).body.status, "open");
    const t = (await view()).threads.find((x: any) => x.kind === "table" && x.last?.kind === "bill" && !x.orderId); assert.equal((await api.post(`/chat/${t.id}/order`, A.waiter, { orderId: other })).status, 422);
    await api.post(`/chat/${t.id}/order`, A.waiter, { orderId: mine }); const w = await see(g); assert.equal(w.order.items.length, 1); assert.deepEqual(Object.keys(w.order).sort(), ["discount", "items", "number", "paid", "status", "step", "total"]);
    const next = await open(await table()); assert.deepEqual([(await see(next)).order, (await see(next)).messages], [undefined, []]);   // the next guest at this table starts empty
  });
  it("another order by changing a link, and a link to one order opens only that one", async () => {
    const a = await bill(), b = await bill(), la = code((await api.post(`/orders/${a}/guest-link`, A.waiter, {})).body.path), lb = code((await api.post(`/orders/${b}/guest-link`, A.waiter, {})).body.path), [c, what, sig] = la.split(".");
    const ga = await open(la); assert.equal((await see(ga)).order.number, (await api.get(`/orders/${a}`, A.owner)).body.number); assert.equal((await order(ga)).body.error, "order_closed");
    const t = (await table()).split(".");
    for (const bad of [`${c}.${lb.split(".")[1]}.${sig}`, `${c}.t${what.slice(1)}.${sig}`, `${c}.o${t[1].slice(1)}.${t[2]}`, `${c}.s.${sig}`, `${c}.${what}.`, `${c}.${what}`, `${B.code}.${what}.${sig}`, "", "x.y.z", `NOPE.${what}.${sig}`, `${c}.x.${sig}`]) assert.equal((await guest(null, "POST", "/open", { link: bad })).status, 401, bad);
    await api.post(`/orders/${a}/void`, A.manager, { reason: "x" }); assert.equal((await guest(ga, "GET")).status, 401);
    assert.equal((await api.post(`/orders/${a}/guest-link`, B.waiter, {})).status, 404);
  });
  it("staff work: a guest's key opens no staff page, and a staff key opens no guest page", async () => {
    const g = await open(await table()), token = g.split(".")[1]; for (const p of ["/snapshot", "/orders", "/chat", "/me", "/connect/links"]) { assert.equal((await api.get(p, token)).status, 401); assert.equal((await fetch(`${srv.base}/api/v1${p}`, { headers: { "x-delve-guest": g } })).status, 401); }
    assert.equal((await guest(`${A.code}.${A.owner}`, "GET")).status, 401); assert.equal((await guest(`${B.code}.${token}`, "GET")).status, 401); assert.equal((await guest(null, "GET")).status, 401);
    const s = JSON.stringify(await see(g)); for (const x of ["staffId", "pin", "username", "connect", "digest", A.tableId]) assert.ok(!s.includes(x), x); assert.ok(!JSON.stringify((await api.get("/snapshot", A.owner)).body.business).includes("key"));
    assert.equal((await guest(g, "POST", "/messages", { id: uuid(), text: "x" }, { origin: "https://evil.test" })).status, 403);
  });
  it("a flood, a closed page, or old codes after new ones were made", async () => {
    const g = await open(await table()); let last = 0; for (let i = 0; i < 21; i++) last = (await say(g, `m${i}`)).status; assert.equal(last, 429); assert.equal((await say(g, "x".repeat(501))).status, 400);
    const ip = { "x-forwarded-for": "10.9.9.9", "x-real-ip": "10.9.9.9" }, l = await table(); let n = 0; for (let i = 0; i < 61; i++) n = (await guest(null, "POST", "/open", { link: l }, ip)).status; assert.equal(n, 429);
    const t = await thread("m19"); await api.post(`/chat/${t.id}/close`, A.waiter, {}); assert.equal((await guest(g, "GET")).status, 401); assert.equal((await api.post(`/chat/${t.id}/messages`, A.waiter, { id: uuid(), text: "x" })).body.error, "visit_closed");
    const h = await open(l); assert.equal((await api.put("/connect", A.manager, { renew: true })).status, 403); await api.put("/connect", A.owner, { renew: true });
    assert.equal((await guest(h, "GET")).status, 401); assert.equal((await guest(null, "POST", "/open", { link: l })).status, 401); assert.equal((await see(await open(await table()))).kind, "table");
    await api.del("/connect", A.owner); assert.equal((await api.get("/connect/links", A.owner)).body.error, "connect_off"); assert.equal((await guest(null, "POST", "/open", { link: l })).status, 401);
  });
});
