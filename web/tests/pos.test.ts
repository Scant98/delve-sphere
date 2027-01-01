/* eslint-disable @typescript-eslint/no-explicit-any */
// The web till's engine (src/lib/pos) against the real server, with the internet failing in every way that matters.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanup, client, openSse, startServer, type Api, type Server, type Sse } from "./harness.ts";
import { tenant, uuid, type Tenant } from "./fixtures.ts";
import { PosEngine, type View } from "../src/lib/pos/engine.ts";
import { Rejected, onBoard } from "../src/lib/pos/ops.ts";
import { dayText, receiptModel, receiptText, slipText, takings, type Printed } from "../src/lib/pos/receipt.ts";
import { splitPay } from "../src/lib/pos/split.ts";
import { translator } from "../src/lib/pos/text.ts";
import { offeredMethods } from "../src/lib/pay-methods.ts";
import appText from "../src/lib/pos/app-text.json" with { type: "json" };

const ok = (r: { status: number; body: any }, status = 200) => assert.equal(r.status, status, JSON.stringify(r.body));
let srv: Server, api: Api, A: Tenant, B: Tenant;
before(async () => { srv = await startServer("a"); api = client(srv); [A, B] = [await tenant(api, "restaurant", "Till A"), await tenant(api, "retail", "Till B")]; }, { timeout: 300_000 });
after(() => cleanup(srv));

type Net = "ok" | "down" | "lost";   // lost = the server gets it, the answer never arrives
class Device {
  store = new Map<string, string>(); net: Net = "ok"; token = ""; sent: string[] = []; full = false;
  ip = `10.200.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  engine = this.boot();
  boot(): PosEngine {
    const fetchIt = async (url: string, init: RequestInit) => {
      if (this.net === "down") throw new TypeError("offline");
      const mode = this.net, path = url.replace("/api/v1", "");
      if (init.method !== "GET" && !path.startsWith("/auth")) this.sent.push(`${init.method} ${path}`);
      const r = await fetch(srv.base + url, { method: init.method, body: init.body, headers: { ...(init.headers as object), "x-forwarded-for": this.ip, ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) } });
      const text = await r.text();
      if (path === "/auth/login" && r.ok) this.token = JSON.parse(text).token;
      if (path === "/auth/logout") this.token = "";
      if (mode === "lost" && init.method !== "GET") throw new TypeError("connection reset");
      return new Response(text || null, { status: r.status });
    };
    return this.engine = new PosEngine({
      fetch: fetchIt as unknown as typeof fetch, newId: uuid, now: Date.now,
      storage: { getItem: (k) => this.store.get(k) ?? null, setItem: (k, v) => { if (this.full) throw new Error("QuotaExceededError"); this.store.set(k, v); }, removeItem: (k) => void this.store.delete(k) },
      stream: (url, on) => {
        let shut = false, sse: Sse | undefined, seen = 0;
        const beat = setInterval(() => { if (!sse) return; if (this.net === "down") { stop(); on.error(true); return; } while (seen < sse.events.length) on.change(JSON.stringify(sse.events[seen++].data)); }, 10);
        const stop = () => { shut = true; clearInterval(beat); sse?.close(); };
        if (this.net === "down") { setTimeout(() => { if (!shut) { stop(); on.error(true); } }, 5); return { close: stop }; }
        void openSse(srv, url.replace("/api/v1", ""), this.token).then((s) => { if (shut) return s.close(); sse = s; if (s.status === 200) on.open(); else { stop(); on.error(true); } });
        return { close: stop };
      },
    });
  }
  /** The app is closed and opened again: only what was saved is left. */
  reopen() { this.engine.stop(); const e = this.boot(); e.start(); return e; }
}
async function until(e: PosEngine, ok: (v: View) => unknown, what = "state") { for (let i = 0; i < 800; i++) { if (ok(e.view())) return e.view(); await new Promise((r) => setTimeout(r, 10)); } throw new Error(`never reached: ${what} ${JSON.stringify({ ...e.view(), products: 0, categories: 0, tables: 0, staff: 0 })}`); }
async function signedIn(t: Tenant, who: string) { const d = new Device(); d.engine.start(); await until(d.engine, (v) => v.phase === "signin"); assert.equal(await d.engine.login(t.code, who, "654321"), "ok"); await until(d.engine, (v) => v.conn === "live", "live"); return d; }
const refused = (fn: () => unknown, code: string) => assert.throws(fn, (e) => e instanceof Rejected && e.code === code, code);
const server = async (t: Tenant, id: string) => (await api.get(`/orders/${id}`, t.owner)).body;
const line = (t: Tenant, name: string, qty = 1) => ({ productId: t.product[name].id, qty });

describe("web till: printing through the Android device beside the printers", () => {
  const station = (t: Tenant, device: string, on: boolean, kinds = ["order", "receipt"]) => api.put("/printer", t.owner, { device, kinds: on ? kinds : [] });
  const queued = (t: Tenant, id: string, device: string) => api.post(`/prints/${id}/queued`, t.owner, { device });
  const take = (t: Tenant, id: string, device: string) => api.post(`/prints/${id}/take`, t.owner, { device });
  const asked = async (t: Tenant, since: number) => (await api.get(`/events?since=${since}&format=json`, t.owner)).body.events.filter((e: any) => e.entity === "print");
  it("an iPad asks, one Android device takes it, once", async () => {
    const d = await signedIn(A, "cashier"), phone = uuid(), other = uuid(), chips = A.product["Chips Kuku"];
    assert.deepEqual(d.engine.view().printer, []);
    const id = d.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku")] }); d.engine.pay(id, "cash", chips.price);
    assert.equal(await d.engine.print(id, "receipt", 300), "failed", "nobody prints here");
    ok(await station(A, other, true, ["order"])); await until(d.engine, (v) => v.printer.join() === "order"); assert.equal(await d.engine.print(id, "receipt", 300), "failed", "only a kitchen printer");
    ok(await station(A, phone, true)); await until(d.engine, (v) => v.printer.length === 2, "the button changes by itself");
    const since = (await api.get("/snapshot", A.owner)).body.seq; assert.deepEqual((await api.get("/snapshot", A.owner)).body.printer, ["order", "receipt"]);
    const job = d.engine.print(id, "receipt"); let e: any;
    while (!e) [e] = await asked(A, since);
    assert.deepEqual([e.type, e.action, e.data.orderId, e.data.kind, e.data.device], ["print.upserted", "asked", id, "receipt", undefined]);
    const [x, y] = await Promise.all([take(A, e.id, phone), take(A, e.id, other)]);
    assert.deepEqual([x.status, y.status].sort(), [200, 409]); const won = x.status === 200 ? x : y;
    assert.deepEqual([won.body.kind, won.body.order.id, won.body.order.status], ["receipt", id, "paid"]);
    ok(await take(A, e.id, won.body.device));   // its answer was lost: the same device may ask again
    let told = false; void job.then(() => { told = true; }); await new Promise((r) => setTimeout(r, 150)); assert.equal(told, false, "taken is not yet in the queue");
    assert.equal((await queued(A, e.id, uuid())).status, 404); ok(await queued(A, e.id, won.body.device)); ok(await queued(A, e.id, won.body.device));
    assert.equal(await job, "sent");
    assert.deepEqual((await asked(A, since)).map((z: any) => z.action), ["asked", "taken", "queued"]);
    // nobody there: told so, and it can still be taken when the device is back
    assert.equal(await d.engine.print(id, "receipt", 200), "silent");
    const late = (await asked(A, since)).at(-1); ok(await take(A, late.id, phone));
    d.net = "down"; assert.equal(await d.engine.print(id, "receipt", 200), "offline"); d.net = "ok";
    ok(await station(A, other, false)); assert.equal((await api.get("/snapshot", A.owner)).body.printer.length, 2, "the other device still prints");
    ok(await station(A, phone, false)); d.engine.wake(); await until(d.engine, (v) => !v.printer.length);
    d.engine.stop();
  });
  it("keeps businesses, roles and unpaid receipts apart", async () => {
    const phone = uuid(), id = uuid(), ask = (t: Tenant, order: string, b: object, as = t.owner) => api.post(`/orders/${order}/print`, as, b);
    ok(await station(A, phone, true));
    const o = await api.post("/orders", A.owner, { id: uuid(), type: "takeaway", items: [{ id: uuid(), productId: A.product["Chips Kuku"].id, qty: 1 }] }); ok(o, 201);
    assert.equal((await ask(A, o.body.id, { id, kind: "receipt" })).body.error, "not_paid");
    ok(await ask(A, o.body.id, { id, kind: "order" }), 202); ok(await ask(A, o.body.id, { id, kind: "order" }), 202);
    assert.equal((await ask(A, o.body.id, { id, kind: "receipt" })).status, 409, "the same id for something else");
    assert.equal((await ask(B, o.body.id, { id: uuid(), kind: "order" })).status, 404); assert.equal((await take(B, id, phone)).status, 404);
    assert.equal((await ask(A, uuid(), { id: uuid(), kind: "order" })).status, 404); assert.equal((await ask(A, o.body.id, { id: "x", kind: "order" })).status, 400);
    assert.equal((await api.post(`/orders/${o.body.id}/print`, undefined, { id: uuid(), kind: "order" })).status, 401);
    ok(await station(A, phone, false));
  });
});

describe("web till: with a connection", () => {
  it("waiter, kitchen and counter see each other's work, up to the receipt", async () => {
    const [w, k, c] = await Promise.all(["waiter", "kitchen", "cashier"].map((r) => signedIn(A, r)));
    const id = w.engine.create({ type: "dine_in", tableId: A.tableId, items: [{ ...line(A, "Chips Kuku"), note: "no pili pili" }, line(A, "Soda", 2)] });
    w.engine.sendToKitchen(id);
    const seen = await until(k.engine, (v) => v.orders.some((o) => o.id === id && o.number > 0 && o.items.some((i) => i.status === "new")), "ticket");
    const o = seen.orders.find((x) => x.id === id)!, chips = o.items.find((i) => i.name === "Chips Kuku")!;
    assert.equal(o.items.find((i) => i.name === "Soda")!.status, "served");
    refused(() => k.engine.status(id, chips.id, "served"), "forbidden");
    k.engine.status(id, chips.id, "ready");
    await until(w.engine, (v) => v.orders.find((x) => x.id === id)?.items.some((i) => i.status === "ready"), "ready on the waiter's phone");
    w.engine.status(id, chips.id, "served"); w.engine.bill(id);
    const bill = (await until(c.engine, (v) => v.orders.find((x) => x.id === id)?.status === "billing", "bill")).orders.find((x) => x.id === id)!;
    refused(() => w.engine.pay(id, "cash", bill.total), "forbidden");
    refused(() => c.engine.pay(id, "mpesa", bill.total + 1, "X"), "overpay");
    c.engine.pay(id, "mpesa", 1000, "QX1"); c.engine.pay(id, "cash", bill.total);
    const paid = (await until(c.engine, (v) => v.pending === 0 && v.orders.find((x) => x.id === id)?.receiptNo, "receipt")).orders.find((x) => x.id === id)!;
    assert.deepEqual({ ...paid, updatedAt: 0 }, { ...(await server(A, id)), updatedAt: 0 });
    const text = receiptText(receiptModel(c.engine.view().business!, paid, "T1", "waiter", translator("sw")));
    assert.match(text, /M-Pesa \(muamala QX1\)/); assert.ok(!/undefined|%\d/.test(text), text);
    assert.equal(takings([paid]).reduce((n, [, x]) => n + x, 0), paid.total);
    assert.ok(!/undefined|%\d/.test(dayText(c.engine.view().business!, [paid], Date.now(), translator("en"))));
    for (const d of [w, k, c]) { assert.deepEqual(d.engine.view().failed, []); d.engine.stop(); }
  });
  it("a method the business added is offered, paid with and printed by its name; a removed one is refused", async () => {
    const lipa = uuid(), url = `/business/payment-methods/${lipa}`, c = await signedIn(A, "cashier"), t = translator("sw");
    ok(await api.put(url, A.owner, { name: "CRDB Lipa", needsRef: false }), 201);
    ok(await api.put("/business/payment-methods/mpesa", A.owner, { name: "Lipa kwa M-Pesa" }));
    const b = (await until(c.engine, (v) => v.business!.payMethods!.some((m) => m.id === lipa) && v.business!.payMethods!.some((m) => m.name === "Lipa kwa M-Pesa"), "both changes")).business!;
    assert.deepEqual(offeredMethods(b).at(-1), { id: lipa, name: "CRDB Lipa", needsRef: false, on: true });
    const id = c.engine.create({ type: "counter", items: [line(A, "Soda", 2)] });
    refused(() => c.engine.pay(id, lipa, 9000), "overpay");
    c.engine.pay(id, "mpesa", 1000, "QX2"); c.engine.pay(id, lipa, 2000);
    const o = (await until(c.engine, (v) => v.pending === 0 && v.orders.find((x) => x.id === id)?.receiptNo, "receipt")).orders.find((x) => x.id === id)!;
    const text = receiptText(receiptModel(b, o, undefined, "c", t)), day = dayText(b, [o], Date.now(), t);
    assert.match(text, /Lipa kwa M-Pesa +1,000\n {2}\(muamala QX2\)/); assert.match(text, /CRDB Lipa +2,000/); assert.match(day, /CRDB Lipa +TZS 2,000/);
    assert.deepEqual(takings([o]), [["mpesa", 1000], [lipa, 2000]]);
    ok(await api.del(url, A.owner)); ok(await api.put("/business/payment-methods/mpesa", A.owner, { name: null }));
    const after = (await until(c.engine, (v) => !v.business!.paymentMethods.includes(lipa), "the removal")).business!;
    assert.match(receiptText(receiptModel(after, o, undefined, "c", t)), /CRDB Lipa/);
    const next = c.engine.create({ type: "counter", items: [line(A, "Soda")] });
    refused(() => c.engine.pay(next, lipa, 1500), "method_disabled");
    // a till whose cache is from before the update still knows the standard methods
    assert.deepEqual(offeredMethods({ paymentMethods: ["cash", "card"] }).map((m) => m.id), ["cash", "card"]);
    assert.deepEqual(c.engine.view().failed, []); c.engine.stop();
  });
  it("one bill can be split over several methods in one step, all or nothing", async () => {
    const c = await signedIn(A, "cashier"), id = c.engine.create({ type: "counter", items: [line(A, "Soda", 2)] });
    const row = (method: string, amount: number, ref = "") => ({ method, amount, needsRef: method !== "cash", ref });
    // cash is recorded last, and only cash gives change
    const s = splitPay([row("cash", 2500), row("mpesa", 1000, "QX9"), row("card", 0)], 3000);
    assert.deepEqual([s.parts.map((p) => p.method), s.given, s.change, s.remaining, s.ready], [["mpesa", "cash"], 3500, 500, 0, true]);
    assert.equal(splitPay([row("mpesa", 1000), row("cash", 2000)], 3000).refMissing, true);
    assert.equal(splitPay([row("mpesa", 2000, "a"), row("card", 1001, "b")], 3000).over, true);
    assert.equal(splitPay([row("mpesa", 3000, "a"), row("cash", 500)], 3000).ready, false);   // already covered
    assert.deepEqual([splitPay([row("cash", 1000)], 3000).remaining, splitPay([row("cash", 0)], 3000).ready], [2000, false]);
    assert.equal(splitPay([{ ...row("mpesa", 1000, "a"), off: true }, row("cash", 2000)], 3000).ready, false);   // switched off meanwhile
    // the second part is refused, so the first is not recorded either
    refused(() => c.engine.paySplit(id, [{ method: "mpesa", amount: 1000, reference: "QX9" }, { method: "card", amount: 2001, reference: "C" }]), "overpay");
    refused(() => c.engine.paySplit(id, []), "invalid");
    assert.equal(c.engine.order(id)!.payments.length, 0);
    c.engine.paySplit(id, s.parts.map((p) => ({ method: p.method, amount: p.amount, reference: p.ref })));
    await until(c.engine, (v) => v.pending === 0 && v.orders.find((x) => x.id === id)?.receiptNo, "receipt");
    const o = await server(A, id);
    assert.deepEqual([o.status, o.paid, o.payments.map((p: { method: string; amount: number }) => [p.method, p.amount])], ["paid", 3500, [["mpesa", 1000], ["cash", 2500]]]);
    assert.deepEqual(takings([o]), [["cash", 2000], ["mpesa", 1000]]);
    assert.deepEqual(c.engine.view().failed, []); c.engine.stop();
  });
  it("the order slip has what was sent; after a print only what is new, then a copy", async () => {
    const w = await signedIn(A, "waiter"), t = translator("en"), at = Date.UTC(2026, 0, 1, 9, 5);
    const id = w.engine.create({ type: "takeaway", customerName: "Asha", items: [{ ...line(A, "Chips Kuku", 2), note: "no pili pili" }] }), slip = (p?: Printed) => slipText(w.engine.order(id)!, undefined, "Neema", at, t, p);
    assert.equal(slip(), null);
    w.engine.sendToKitchen(id);
    const first = slip()!; assert.match(first.text, /^Takeaway\n(Order #\d+ {2})?12:05\nWaiter: Neema\nCustomer: Asha\n-+\n2 x Chips Kuku\n {2}Note: no pili pili\n-+\nTotal: TZS [\d,]+$/);
    w.engine.add(id, A.product["Soda"].id); assert.doesNotMatch(slip()!.text, /Soda|Total/);   // not sent yet
    w.engine.sendToKitchen(id);
    const more = slip(first.marks)!; assert.match(more.text, /-\n1 x Soda\n-+\n\(Printed before:\)\n2 x Chips Kuku\n[\s\S]+Total/); assert.doesNotMatch(more.text, /COPY/);
    const copy = slip(more.marks)!.text; assert.doesNotMatch(copy, /before/); assert.match(copy, /^\*\*\* COPY \*\*\*/); assert.match(copy, /Chips[\s\S]+Soda[\s\S]+Total/);
    // the cook hears of a dish that was changed or cancelled after the slip, once
    const o = w.engine.order(id)!, [chips, soda] = o.items, of = (items: typeof o.items, p: Printed) => slipText({ ...o, items }, undefined, undefined, at, t, p);
    const fix = of([{ ...chips, qty: 3 }, { ...soda, voided: true }], more.marks)!; assert.match(fix.text, /\*\* Changed \*\*\n3 x Chips Kuku[\s\S]+\*\* Cancelled \*\*\n1 x Soda/); assert.doesNotMatch(fix.text, /COPY/);
    assert.match(of([{ ...chips, voided: true }], more.marks)!.text, /Cancelled \*\*\n2 x Chips Kuku/);
    assert.match(of([{ ...chips, qty: 3 }, { ...soda, voided: true }], { ...more.marks, ...fix.marks })!.text, /COPY/);
    w.engine.stop();
  });
  it("food paid for first is still cooked, and a voided order is not", async () => {
    const [c, k, m] = await Promise.all(["cashier", "kitchen", "manager"].map((r) => signedIn(A, r)));
    const id = c.engine.create({ type: "takeaway", customerName: "Asha", items: [line(A, "Chips Kuku")] });
    c.engine.pay(id, "cash", 10_000);
    const o = (await until(k.engine, (v) => v.orders.find((x) => x.id === id)?.status === "paid")).orders.find((x) => x.id === id)!;
    assert.equal(onBoard(o, Date.now()).length, 1);
    k.engine.status(id, o.items[0].id, "ready");
    await until(c.engine, (v) => v.orders.find((x) => x.id === id)?.items[0].status === "ready");
    assert.deepEqual(k.engine.view().failed, []);
    assert.equal(onBoard({ ...o, items: [{ ...o.items[0], status: "ready" }] }, o.updatedAt + 16 * 60_000).length, 0);
    const v = m.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku")] }); m.engine.sendToKitchen(v); m.engine.void(v, "Mistake");
    await until(m.engine, (x) => x.pending === 0);
    assert.equal((await api.post(`/orders/${v}/items/${(await server(A, v)).items[0].id}/status`, A.kitchen, { status: "ready" })).body.error, "order_closed");
    for (const d of [c, k, m]) d.engine.stop();
  });
  it("a command the server refuses is shown, the rest goes on, and discarding leaves the server's version", async () => {
    const c = await signedIn(A, "cashier");
    c.net = "down";
    const id = c.engine.create({ type: "takeaway", items: [line(A, "Soda")] }), other = c.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku")] });
    await api.patch(`/products/${A.product.Soda.id}`, A.owner, { available: false }).then(async (r) => { if (r.status >= 400) await api.put(`/products/${A.product.Soda.id}`, A.owner, { ...c.engine.view().products.find((p) => p.id === A.product.Soda.id), available: false }); });
    c.net = "ok"; c.engine.wake();
    const v = await until(c.engine, (x) => x.pending === 0, "queue empty");
    assert.equal(v.failed.length, 1); assert.equal(v.failed[0].code, "product_unavailable");
    assert.ok(!v.orders.some((o) => o.id === id)); assert.equal((await server(A, other)).total, A.product["Chips Kuku"].price);
    c.engine.discard(id); assert.equal(c.engine.view().failed.length, 0); c.engine.stop();
  });
});

describe("web till: without a connection", () => {
  it("a whole sale made offline survives closing the app and arrives once", async () => {
    const d = await signedIn(B, "cashier"), [name] = Object.keys(B.product);
    d.net = "down";
    const id = d.engine.create({ type: "counter", items: [line(B, name, 2)] }), total = d.engine.order(id)!.total;
    d.engine.discount(id, 100, "Regular"); d.engine.pay(id, "cash", total + 500);
    assert.equal(d.engine.order(id)!.status, "paid"); assert.equal(d.engine.order(id)!.total, total - 100);
    const again = d.reopen();
    assert.equal(again.view().phase, "ready"); assert.equal(again.view().pending, 3); assert.equal(again.order(id)!.status, "paid");
    d.net = "ok"; again.wake();
    await until(again, (v) => v.pending === 0 && v.conn === "live", "sent");
    const s = await server(B, id);
    assert.deepEqual([s.status, s.total, s.payments.length, again.view().failed.length], ["paid", total - 100, 1, 0]);
    again.stop();
  });
  it("answers lost on the way back never make a second order, payment or complaint", async () => {
    const d = await signedIn(A, "manager");
    d.net = "lost";
    const id = d.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku")] });
    d.engine.sendToKitchen(id); d.engine.bill(id); d.engine.pay(id, "cash", 50_000);
    for (let i = 0; i < 4; i++) { d.net = "lost"; const n = d.sent.length; d.engine.wake(); await until(d.engine, () => d.sent.length > n || !d.engine.view().pending); await new Promise((r) => setTimeout(r, 80)); d.net = "ok"; d.engine.wake(); await new Promise((r) => setTimeout(r, 80)); }
    d.net = "ok"; d.engine.wake();
    const v = await until(d.engine, (x) => x.pending === 0, "sent"), s = await server(A, id);
    assert.deepEqual([v.failed, s.status, s.payments.length, s.items.length], [[], "paid", 1, 1]);
    assert.ok(d.sent.filter((x) => x === "POST /orders").length >= 2, "the first order was really repeated");
    d.engine.stop();
  });
  it("someone else's change arriving does not undo work still waiting to be sent", async () => {
    const d = await signedIn(A, "waiter");
    const id = d.engine.create({ type: "dine_in", tableId: A.tableId, items: [line(A, "Chips Kuku")] });
    await until(d.engine, (v) => v.pending === 0);
    d.net = "down"; d.engine.add(id, A.product["Chips Kuku"].id); d.engine.sendToKitchen(id);
    await api.post(`/orders/${id}/discount`, A.manager, { amount: 500 });
    d.net = "ok"; d.engine.wake();
    await until(d.engine, (v) => v.pending === 0 && v.orders.find((o) => o.id === id)?.discount === 500);
    const s = await server(A, id);
    assert.deepEqual([s.items.reduce((n: number, i: any) => n + i.qty, 0), s.items.every((i: any) => i.status === "new"), d.engine.order(id)!.total], [2, true, s.total]);
    d.engine.stop();
  });
  it("money is never put on a different bill than the customer saw", async () => {
    const d = await signedIn(A, "manager"), chips = A.product["Chips Kuku"];
    const put = (p: object) => api.put(`/products/${chips.id}`, A.owner, { ...prod, ...p }), prod = d.engine.view().products.find((p) => p.id === chips.id)!;
    const open = d.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku")] }); d.engine.sendToKitchen(open);   // so that one more is a new line
    await until(d.engine, (v) => v.pending === 0);
    d.net = "down";
    d.engine.add(open, chips.id); d.engine.pay(open, "cash", chips.price * 2);
    const fresh = d.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku")] }); d.engine.pay(fresh, "cash", chips.price);
    assert.equal((await put({ price: chips.price - 1000 })).status, 200);
    d.net = "ok"; d.engine.wake();
    const v = await until(d.engine, (x) => x.pending === 0);
    assert.deepEqual(v.failed.map((x) => `${x.op.t} ${x.code}`), ["add price_changed", "pay earlier", "create price_changed", "pay earlier"]);
    assert.equal((await server(A, open)).payments.length, 0);
    assert.equal(d.reopen().view().failed.length, 4, "still listed after the app was closed");
    refused(() => d.engine.pay(open, "cash", chips.price), "unresolved");
    await put({ price: chips.price }); d.engine.retry(open);
    await until(d.engine, (x) => x.pending === 0 && x.conn === "live");
    assert.deepEqual([d.engine.view().failed.length, (await api.get(`/orders/${fresh}`, A.owner)).status], [2, 404], "only the order that was asked for");
    d.engine.retry(fresh);
    await until(d.engine, (x) => x.pending === 0 && x.conn === "live");
    assert.deepEqual([d.engine.view().failed, (await server(A, open)).status, (await server(A, fresh)).status], [[], "paid", "paid"]);
    d.engine.stop();
  });
  it("refuses locally what the server would refuse: too many lines, less than was paid", async () => {
    const d = await signedIn(A, "manager");
    refused(() => d.engine.create({ type: "takeaway", items: Array.from({ length: 101 }, () => line(A, "Chips Kuku")) }), "too_many");
    const id = d.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku", 2)] }); d.engine.pay(id, "cash", A.product["Chips Kuku"].price + 1);
    refused(() => d.engine.update(id, d.engine.order(id)!.items[0].id, { qty: 1 }), "has_payments");
    await until(d.engine, (v) => v.pending === 0); d.engine.stop();
  });
  it("a window that lost the till takes no more sales, even when its sign-in finishes late", async () => {
    const d = new Device(); d.engine.start(); await until(d.engine, (v) => v.phase === "signin");
    const late = d.engine.login(A.code, "cashier", "654321"); d.engine.stop();
    assert.equal(await late, "offline"); assert.equal(d.engine.view().phase, "elsewhere");
    const s = await signedIn(A, "cashier"); s.engine.stop();
    refused(() => s.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku")] }), "unauthorized");
  });
  it("refuses a sale it cannot save, instead of losing it later", async () => {
    const d = await signedIn(A, "cashier"); d.full = true;
    refused(() => d.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku")] }), "storage");
    assert.equal(d.engine.view().pending, 0); d.full = false; d.engine.stop();
  });
});

describe("web till: whose work it is", () => {
  it("sales of one person are never sent by the next", async () => {
    const d = await signedIn(A, "cashier");
    d.net = "down"; const id = d.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku")] });
    assert.equal(await d.engine.logout(), false, "cannot sign out without the server");
    // The browser's cookie now belongs to someone else, as after a sign-in in another tab.
    d.token = (await api.login(A.code, "waiter2", "654321")).body.token;
    d.net = "ok"; d.engine.wake();
    await until(d.engine, (v) => v.phase === "signin" && v.expired, "asked to sign in again");
    assert.equal((await api.get(`/orders/${id}`, A.owner)).status, 404);
    assert.equal(await d.engine.login(A.code, "waiter2", "654321"), "unsent");
    assert.deepEqual(d.engine.view().unsent, { name: "cashier", count: 1 });
    await d.engine.settle(false);
    assert.equal(await d.engine.login(A.code, "cashier", "654321"), "ok");
    await until(d.engine, (v) => v.pending === 0);
    assert.equal((await server(A, id)).staffId, A.ids.cashier); d.engine.stop();
  });
  it("erasing someone's unsent work is a choice, and nothing of the old business stays", async () => {
    const d = await signedIn(A, "cashier");
    d.net = "down"; d.engine.create({ type: "takeaway", items: [line(A, "Chips Kuku")] }); d.token = ""; d.net = "ok"; d.engine.wake();
    await until(d.engine, (v) => v.phase === "signin");
    assert.equal(await d.engine.login(B.code, "cashier", "654321"), "unsent"); await d.engine.settle(true);
    const v = await until(d.engine, (x) => x.conn === "live");
    assert.deepEqual([v.pending, v.business!.name, v.orders.some((o) => o.items.some((i) => i.productId === A.product["Chips Kuku"].id))], [0, "Till B", false]);
    assert.ok(!JSON.stringify([...d.store]).includes("Till A")); d.engine.stop();
  });
  it("the server refuses a request made for someone else", async () => {
    assert.equal((await api.get("/me", A.waiter, { "x-delve-staff": A.ids.waiter })).status, 200);
    assert.equal((await api.get("/me", A.waiter, { "x-delve-staff": A.ids.cashier })).status, 401);
    const s = await openSse(srv, `/events?since=0&as=${A.ids.cashier}`, A.waiter); assert.equal(s.status, 401);
  });
});

it("both languages have every text", () => {
  const { en, sw } = appText as Record<string, Record<string, string>>;
  assert.deepEqual(Object.keys(en).filter((k) => !(k in sw)), []);
  const marks = (s: string) => [...s.matchAll(/%(\d)\$/g)].map((m) => m[1]).sort().join();
  for (const k of Object.keys(en)) assert.equal(marks(en[k]), marks(sw[k]), k);
});

describe("web till: the cashier's typed line, and closing a shift", () => {
  it("adds a typed line to an open bill and sends it to the kitchen at once, also after being offline", async () => {
    const t = await tenant(api, "restaurant", "Till D"), d = await signedIn(t, "cashier"), id = d.engine.create({ type: "takeaway", items: [line(t, "Soda")] });
    d.net = "down"; d.engine.addCustomAndSend(id, "Birthday cake", 45_000);
    const here = d.engine.order(id)!; assert.deepEqual([here.items[1].name, here.items[1].status, here.total], ["Birthday cake", "new", 45_000 + t.product.Soda.price]);
    for (const [n, p] of [["", 5], ["x", 0], ["x", 1.5]] as const) refused(() => d.engine.addCustomAndSend(id, n, p), "invalid");
    d.net = "ok"; d.engine.wake(); await until(d.engine, (v) => !v.pending && !v.failed.length, "sent");
    const o = await server(t, id); assert.deepEqual([o.items[1].productId, o.items[1].unitPrice, o.items[1].status, o.items[0].status], [null, 45_000, "new", "draft"]);
    d.engine.stop();
  });
  it("the cashier's till hears of a waiting waiter, and the waiter of the answer", async () => {
    const t = await tenant(api, "restaurant", "Till C"), w = await signedIn(t, "waiter"), c = await signedIn(t, "cashier");
    const id = w.engine.create({ type: "takeaway", items: [line(t, "Soda")] }); await until(c.engine, (v) => v.orders.some((o) => o.id === id));
    c.engine.pay(id, "cash", t.product.Soda.price); await until(c.engine, (v) => !v.pending);
    const view = await w.engine.ask<any>("/shift"); assert.ok("data" in view); assert.equal(view.data.total, t.product.Soda.price);
    const sent = await w.engine.ask<any>("/shift", { id: uuid(), seen: view.data.byMethod }); assert.ok("data" in sent);
    await until(c.engine, (v) => v.waiting.length === 1, "waiting"); assert.equal(c.reopen().view().waiting.length, 1, "also after a restart");
    assert.deepEqual(await c.engine.ask("/shift", { id: uuid(), seen: {} }), { bad: "waiters_waiting" });
    assert.ok("data" in await c.engine.ask(`/shift/${sent.data.id}`, { action: "confirm" })); await until(w.engine, (v) => !v.waiting.length, "answered");
    w.net = "down"; assert.deepEqual(await w.engine.ask("/shift"), { bad: "offline" }); w.engine.stop(); c.engine.stop();
  });
});
