/* eslint-disable @typescript-eslint/no-explicit-any */
// Service Desk: from "need help?" to the guest's own word that it is right, with one person in between.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanup, client, startServer, type Api, type Server } from "./harness.ts";
import { tenant, uuid, type Tenant } from "./fixtures.ts";
import { draft, summary } from "../src/lib/pos/desk.ts";
import { translator } from "../src/lib/pos/text.ts";
import { ISSUE_KINDS, type Issue, type Order } from "../src/lib/types.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant, link = "", people: any[] = [];
before(async () => {
  srv = await startServer("a"); api = client(srv); A = await tenant(api, "restaurant", "Desk A"); B = await tenant(api, "restaurant", "Desk B");
  for (const t of [A, B]) await api.put("/connect", t.owner, {});
  link = (await api.get("/connect/links", A.owner)).body.tables.find((t: any) => t.id === A.tableId).path.split("#")[1]; people = (await api.get("/snapshot", A.owner)).body.staff;
}, { timeout: 300_000 });
after(() => cleanup(srv));
const g = async (key: string | null, method: string, path = "", body?: unknown) => { const r = await fetch(`${srv.base}/api/v1/guest${path}`, { method, headers: { ...(key ? { "x-delve-guest": key } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json() as any }; };
const scan = async () => (await g(null, "POST", "/open", { link })).body.token as string, id = (who: string) => people.find((p) => p.username === who).id;
const help = (k: string, more: object = {}, issueId = uuid()) => g(k, "POST", "/help", { id: issueId, kind: "cold", ...more }).then((r) => ({ ...r, id: issueId }));
const desk = async (who = A.waiter) => (await api.get("/issues", who)).body, find = async (i: string) => { const d = await desk(); return [...d.open, ...d.done].find((x: any) => x.id === i); };
const served = async (who = A.waiter) => { const o = uuid(), item = uuid(); await api.post("/orders", who, { id: o, type: "dine_in", tableId: A.tableId, items: [{ id: item, productId: A.product["Chips Kuku"].id, qty: 1 }] }); await api.post(`/orders/${o}/send`, who, {}); await api.post(`/orders/${o}/items/${item}/status`, A.kitchen, { status: "ready" }); return o; };
const solve = (i: string, who = A.waiter, b: object = { fix: "remade" }) => api.post(`/issues/${i}/solve`, who, b), verdict = (k: string, issueId: string, ok: boolean) => g(k, "POST", "/help/verdict", { issueId, ok });

describe("service desk", () => {
  it("goes to the one who serves the table, is answered, solved, and closed by the guest", async () => {
    const o = await served(), k = await scan(), h = await help(k, { kind: "cold", text: "Quite cold", lang: "sw" }); assert.equal(h.status, 200);
    assert.equal((await help(k, {}, h.id)).status, 200); assert.equal((await help(k)).body.error, "help_waiting");
    let i = await find(h.id); assert.deepEqual([i.status, i.owner.name, i.table, i.orderId, i.lang, i.text, i.happy], ["open", "waiter", (await g(k, "GET")).body.table, undefined, "sw", "Quite cold", false]);
    assert.equal((await g(k, "GET")).body.order, undefined);   // asking for help shows nobody's bill
    await api.post(`/chat/${i.thread}/order`, A.waiter, { orderId: o });
    await api.post(`/chat/${i.thread}/messages`, A.waiter, { id: uuid(), text: "Sorry!" }); i = await find(h.id); assert.equal(i.status, "working"); assert.ok(i.answeredAt); assert.deepEqual([(await g(k, "GET")).body.issue.status, (await g(k, "GET")).body.issue.owner], ["working", "waiter"]);
    assert.equal((await solve(h.id)).body.status, "solved"); assert.equal((await solve(h.id, A.cashier)).body.solver, "waiter");
    assert.equal((await g(k, "GET")).body.issue.status, "solved"); await verdict(k, h.id, false); i = await find(h.id); assert.deepEqual([i.status, i.reopened, i.solvedAt, i.owner.name, i.at < Date.now()], ["open", 1, undefined, "waiter", true]);
    await solve(h.id, A.manager, { fix: "discount", note: "10%" }); await verdict(k, h.id, true); await verdict(k, h.id, false); i = await find(h.id);
    assert.deepEqual([i.status, i.happy, i.solver, i.fix, i.note, i.reopened], ["closed", true, "manager", "discount", "10%", 1]); assert.equal((await g(k, "GET")).body.issue, undefined);
    assert.equal((await api.get(`/orders/${o}`, A.owner)).body.discount, 0);   // it is a note, not a discount
    const again = await help(k, { kind: "late", item: "Chips Kuku" }); assert.equal(again.status, 200); assert.equal((await find(again.id)).item, "Chips Kuku"); assert.equal((await find(again.id)).orderId, o); await solve(again.id);
  });
  it("one person has it: anyone may take it, only a manager gives it away", async () => {
    const k = await scan(), h = await help(k), give = (who: string, staffId: string) => api.post(`/issues/${h.id}/owner`, who, { staffId });
    assert.equal((await give(A.cashier, id("cashier"))).body.owner.name, "cashier"); assert.equal((await give(A.cashier, id("waiter"))).status, 403); assert.equal((await give(A.manager, id("waiter"))).body.owner.name, "waiter"); assert.equal((await give(A.manager, id("kitchen"))).status, 422);
    assert.equal((await api.get("/issues", A.kitchen)).status, 403); assert.equal((await solve(h.id, B.owner)).status, 404); assert.ok(!JSON.stringify(await desk(B.owner)).includes(h.id));
    assert.equal((await solve(h.id, A.waiter, { fix: "other" })).status, 422); await solve(h.id); assert.equal((await give(A.manager, id("cashier"))).body.error, "issue_closed");
  });
  it("a guest can only answer for their own problem, and names only a dish they can see", async () => {
    const k = await scan(), other = await scan(), h = await help(k, { item: "Secret dish", kind: "wrong" }); assert.equal((await find(h.id)).item, undefined); await solve(h.id);
    assert.equal((await verdict(other, h.id, true)).status, 404); assert.equal((await find(h.id)).status, "solved"); assert.equal((await help(other, {}, h.id)).status, 409); assert.equal((await help(k, { kind: "nonsense" })).status, 400);
    const s = JSON.stringify((await api.get("/events?since=0&format=json", A.owner)).body); assert.ok(s.includes('"issue.upserted"') && !s.includes("Quite cold"));
  });
  it("what a guest says out loud is written down by the waiter; nobody is asked, and it is closed when solved", async () => {
    const o = await served(), i = uuid(), log = () => api.post("/issues", A.waiter, { id: i, orderId: o, kind: "missing", item: "Soda", text: "No soda" }); assert.equal((await log()).status, 201); assert.equal((await log()).body.id, i);
    const x = await find(i); assert.deepEqual([x.status, x.owner.name, x.by, x.thread], ["working", "waiter", "waiter", undefined]); assert.equal((await solve(i, A.waiter, { fix: "brought" })).body.status, "closed"); assert.equal((await api.post("/issues", A.kitchen, { id: uuid(), orderId: o, kind: "cold" })).status, 403); assert.equal((await api.post("/issues", B.waiter, { id: uuid(), orderId: o, kind: "cold" })).status, 404);
  });
  it("the owner sees how often, how fast, what and who; repeats are counted", async () => {
    assert.equal((await api.get("/issues/report", A.waiter)).status, 403); const r = (await api.get("/issues/report", A.owner)).body;
    assert.deepEqual([r.total, r.open, r.happy, r.reopened], [5, 0, 1, 1]); assert.deepEqual(r.kinds[0], { name: "cold", count: 2 }); assert.deepEqual(r.dishes.map((d: any) => d.name).sort(), ["Chips Kuku", "Soda"]); assert.equal(r.people.reduce((n: number, p: any) => n + p.count, 0), 5); assert.ok(r.people.some((p: any) => p.name === "manager" && p.count === 1)); assert.ok(r.solve >= 0 && r.answer >= 0);
    const k = await scan(), h = await help(k); assert.ok((await find(h.id)).again >= 2);
  });
});

describe("service desk: the words", () => {
  const M = 60_000, at = Date.UTC(2027, 0, 5, 12, 0), i = (more: object = {}) => ({ id: "x", kind: "cold", status: "open", lang: "en", at, happy: false, reopened: 0, again: 0, item: "Pilau", ...more }) as Issue;
  const o = (more: object = {}) => ({ number: 7, status: "open", total: 9000, items: [{ name: "Pilau", qty: 2, voided: false, sentAt: at - 40 * M, readyAt: at - 14 * M }, { name: "Soda", qty: 1, voided: false, sentAt: at - 40 * M }, { name: "Chai", qty: 1, voided: true }], ...more }) as unknown as Order;
  const say = (x: Issue, y?: Order, l: "en" | "sw" = "en") => summary(x, y, translator(l), (n) => `TZS ${n}`, at + 5 * M);
  it("states only what the order knows", () => {
    const s = say(i(), o()); assert.equal(s[0], "Food is cold: Pilau"); assert.match(s[1], /#7: 2 × Pilau, 1 × Soda$/); assert.match(s[2], /Cooked in 26 min, then stood ready for 14 min/); assert.match(s[3], /TZS 9000, not paid/); assert.equal(s.length, 4);
    assert.match(say(i({ item: "Soda", kind: "late" }), o())[2], /45 min ago, not ready/); assert.deepEqual(say(i({ item: undefined })), ["Food is cold"]);
    const all = say(i({ again: 3, reopened: 2 }), o({ status: "paid", promise: { from: at - 30 * M, to: at - 20 * M } })).join("|"); assert.match(all, /14:40, and that had passed/); assert.match(all, /paid\|.*3 times.*\|.*2 times/);
  });
  it("has a draft for every kind in both languages, without gaps", () => {
    for (const l of ["en", "sw"] as const) for (const kind of ISSUE_KINDS) for (const item of ["Pilau", undefined]) { const d = draft(i({ kind, item, reopened: 1 }), translator(l)); assert.ok(d.length > 40 && !/%|undefined|hd_/.test(d), d); }
    assert.ok(!say(i({ again: 1, reopened: 1 }), o(), "sw").some((x) => /%|undefined|hd_/.test(x)));
  });
});
