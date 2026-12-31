/* eslint-disable @typescript-eslint/no-explicit-any */
// Pay Match: money that was asked for, the provider's signed report, and the many ways the two can meet. The provider is simulated; no money moves.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHmac } from "node:crypto";
import path from "node:path";
import { promisify } from "node:util";
import { cleanup, client, openSse, startServer, type Api, type Server } from "./harness.ts";
import { tenant, uuid, type Tenant } from "./fixtures.ts";
import { PosEngine, type View } from "../src/lib/pos/engine.ts";
import { payCode, Rejected } from "../src/lib/pos/ops.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant, key = "", keyB = "", n = 0;
const on = async (t: Tenant) => { const r = await api.put("/payments/confirmations", t.owner, {}); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.secret as string; };
before(async () => { srv = await startServer("a"); api = client(srv); A = await tenant(api, "restaurant", "Match A"); B = await tenant(api, "restaurant", "Match B"); key = await on(A); keyB = await on(B); }, { timeout: 300_000 });
after(() => cleanup(srv));

const notify = async (b: any, o: { t?: Tenant; key?: string; ts?: number; raw?: string } = {}) => {
  const raw = o.raw ?? JSON.stringify({ method: "mpesa", ...b }), ts = o.ts ?? Date.now();
  const r = await fetch(`${srv.base}/api/v1/payments/notify`, { method: "POST", body: raw, headers: { "content-type": "application/json", "x-delve-business": (o.t ?? A).code, "x-delve-timestamp": String(ts), "x-delve-signature": "sha256=" + createHmac("sha256", o.key ?? key).update(`${ts}.${raw}`).digest("hex") } });
  return { status: r.status, body: await r.json() as any };
};
const ref = () => `QX${Date.now().toString(36)}${++n}`.toUpperCase(), chips = () => A.product["Chips Kuku"].id, price = () => A.product["Chips Kuku"].price;
const bill = async (qty = 2) => { const id = uuid(), r = await api.post("/orders", A.cashier, { id, type: "takeaway", items: [{ id: uuid(), productId: chips(), qty }] }); assert.equal(r.status, 201); return id; };
const ask = (o: string, amount: number, id = uuid(), method = "mpesa") => api.post(`/orders/${o}/requests`, A.cashier, { id, method, amount }).then((r) => ({ ...r, id }));
const order = async (id: string) => (await api.get(`/orders/${id}`, A.owner)).body, money = async () => (await api.get("/payments/received", A.cashier)).body;
const sales = async () => (await api.get("/home", A.owner)).body.till as { gross: number; orders: number };

describe("pay match: asked for and confirmed", () => {
  it("cash and mobile money: pending is not paid, the report settles the bill, and a repeat changes nothing", async () => {
    const id = await bill(2), total = price() * 2, cash = 5000, rest = total - cash, was = await sales();
    await api.post(`/orders/${id}/payments`, A.cashier, { id: uuid(), method: "cash", amount: cash });
    const r = await ask(id, rest); assert.equal(r.status, 201);
    assert.deepEqual([r.body.status, r.body.paid, r.body.requests.length, r.body.requests[0].amount], ["open", cash, 1, rest]);
    assert.equal((await ask(id, rest, r.id)).status, 200); assert.equal((await order(id)).requests.length, 1);
    assert.equal((await ask(id, 1)).body.error, "overpay");
    assert.equal((await sales()).gross, was.gross);
    const x = { reference: ref(), amount: rest, account: payCode(r.id), payer: "0754***321" };
    assert.deepEqual((await notify(x)).body.outcome, "settled");
    const o = await order(id); assert.deepEqual([o.status, o.paid, o.payments.length, o.requests, !!o.receiptNo], ["paid", total, 2, undefined, true]); assert.equal(o.payments[1].reference, x.reference);
    const many = await Promise.all([1, 2, 3, 4].map(() => notify({ ...x, reference: x.reference.toLowerCase() }))); assert.ok(many.every((m) => m.status === 200 && m.body.outcome === "repeat"));
    assert.deepEqual({ ...(await order(id)) }, { ...o }); const now = await sales(); assert.deepEqual([now.gross, now.orders], [was.gross + total, was.orders + 1]);
    assert.equal((await money()).today.find((m: any) => m.reference === x.reference).repeats, 4);
    assert.equal((await notify({ ...x, amount: rest + 1 })).body.error, "reference_conflict");
  });
  it("the same report arriving many times at once is one payment", async () => {
    const id = await bill(1), r = await ask(id, price()), x = { reference: ref(), amount: price(), account: payCode(r.id) };
    const l = await Promise.all(Array.from({ length: 8 }, () => notify(x)));
    assert.equal(l.filter((y) => y.body.outcome === "settled").length, 1); assert.equal((await order(id)).payments.length, 1);
  });
  it("whichever comes first, the cashier's typing or the report, it is paid once", async () => {
    const id = await bill(1), r = await ask(id, price()), x = ref();
    assert.equal((await api.post(`/orders/${id}/payments`, A.cashier, { id: r.id, method: "mpesa", amount: price(), reference: ` ${x.toLowerCase()} ` })).status, 201);
    const late = await notify({ reference: x, amount: price(), account: payCode(r.id) }); assert.equal(late.body.outcome, "settled");
    assert.equal((await order(id)).payments.length, 1); assert.ok(!(await money()).waiting.some((m: any) => m.reference === x));
    const id2 = await bill(1), r2 = await ask(id2, price()), y = ref(); await notify({ reference: y, amount: price(), account: payCode(r2.id) });
    assert.equal((await api.post(`/orders/${id2}/payments`, A.cashier, { id: r2.id, method: "mpesa", amount: price(), reference: y })).status, 200); assert.equal((await order(id2)).payments.length, 1);
  });
  it("cancelling, closing or voiding a bill stops the waiting; money that still comes is kept aside", async () => {
    const a = await bill(1), ra = await ask(a, price()); await api.post(`/orders/${a}/requests/${ra.id}/cancel`, A.cashier, {}); assert.equal((await order(a)).requests, undefined);
    const b = await bill(1), rb = await ask(b, price()); await api.post(`/orders/${b}/payments`, A.cashier, { id: uuid(), method: "cash", amount: price() }); assert.equal((await order(b)).requests, undefined);
    const c = await bill(1), rc = await ask(c, price()); assert.equal((await api.post(`/orders/${c}/void`, A.manager, { reason: "x" })).status, 200);
    for (const [o, r] of [[a, ra], [b, rb], [c, rc]] as const) { const was = await order(o); assert.equal((await notify({ reference: ref(), amount: price(), account: payCode(r.id) })).body.outcome, "waiting"); assert.deepEqual(await order(o), was); }
  });
});

describe("pay match: money without a bill", () => {
  it("is never guessed from the amount; a cashier chooses, once", async () => {
    const a = await bill(1), b = await bill(1), r = await ask(a, price()), x = ref();
    assert.equal((await notify({ reference: x, amount: price() })).body.outcome, "waiting"); assert.equal((await order(a)).status, "open");
    const m = (await money()).waiting.find((y: any) => y.reference === x);
    assert.equal((await api.post(`/payments/received/${m.id}/match`, A.waiter, { orderId: a })).status, 403);
    assert.equal((await api.post(`/payments/received/${m.id}/match`, B.owner, { orderId: a })).status, 404);
    const [p, q] = await Promise.all([a, b].map((orderId) => api.post(`/payments/received/${m.id}/match`, A.cashier, { orderId })));
    assert.deepEqual([p.status, q.status].sort(), [201, 409]); assert.equal((await order(a)).payments.length + (await order(b)).payments.length, 1);
    const won = p.status === 201 ? a : b; assert.equal((await api.post(`/payments/received/${m.id}/match`, A.cashier, { orderId: won })).status, 200); if (won === a) assert.equal((await order(a)).payments[0].id, r.id);
  });
  it("a different amount, method or number waits, and can be put on the bill as it is", async () => {
    const id = await bill(2), r = await ask(id, price() * 2), code = payCode(r.id), x = ref();
    assert.equal((await notify({ reference: x, amount: price(), account: code })).body.outcome, "waiting");
    assert.equal((await notify({ reference: ref(), amount: price() * 2, account: code, method: "airtelmoney" })).body.outcome, "waiting");
    assert.equal((await notify({ reference: ref(), amount: price() * 2, account: "000000" })).body.outcome, "waiting");
    const m = (await money()).waiting.find((y: any) => y.reference === x), o = (await api.post(`/payments/received/${m.id}/match`, A.cashier, { orderId: id })).body;
    assert.deepEqual([o.status, o.paid, o.payments[0].reference], ["open", price(), x]);
    const big = (await money()).waiting.find((y: any) => y.amount === price() * 2); assert.equal((await api.post(`/payments/received/${big.id}/match`, A.cashier, { orderId: id })).body.error, "overpay");
    assert.equal((await api.post(`/payments/received/${big.id}/dismiss`, A.cashier, { note: "x" })).status, 403);
    const v = await api.post(`/payments/received/${big.id}/dismiss`, A.manager, { note: "Rent" }); assert.ok(!v.body.waiting.some((y: any) => y.id === big.id)); assert.match(v.body.today.find((y: any) => y.id === big.id).note, /Rent \(/);
  });
});

describe("pay match: who may report", () => {
  it("only a fresh, signed report for this business", async () => {
    const id = await bill(1), r = await ask(id, price()), x = { reference: ref(), amount: price(), account: payCode(r.id) };
    for (const o of [{ key: "wrong" }, { key: keyB }, { ts: Date.now() - 11 * 60_000 }, { t: { ...A, code: "NOPE" } as Tenant }]) assert.equal((await notify(x, o)).status, 401);
    assert.equal((await notify(x, { t: B, key: keyB })).body.outcome, "waiting"); assert.equal((await order(id)).status, "open");
    assert.equal((await notify({ ...x, method: "cash" })).status, 400); assert.equal((await notify({ ...x, amount: -5 })).status, 400); assert.equal((await notify({}, { raw: "{" })).status, 400); assert.equal((await notify({}, { raw: " ".repeat(9000) })).status, 413);
    assert.equal((await notify(x)).body.outcome, "settled");
  });
  it("the key belongs to the owner, is shown once, and ends with a new one", async () => {
    for (const t of [B.manager, B.cashier]) assert.equal((await api.put("/payments/confirmations", t, {})).status, 403);
    const next = await on(B); assert.equal((await notify({ reference: ref(), amount: 1 }, { t: B, key: keyB })).status, 401); assert.equal((await notify({ reference: ref(), amount: 1 }, { t: B, key: next })).status, 200);
    const s = JSON.stringify((await api.get("/snapshot", B.owner)).body); assert.ok(s.includes('"confirms":true') && !s.includes(next)); assert.ok(!JSON.stringify((await api.get("/events?since=0&format=json", B.owner)).body).includes(next));
    assert.equal((await api.del("/payments/confirmations", B.owner)).body.business.confirms, undefined); assert.equal((await notify({ reference: ref(), amount: 1 }, { t: B, key: next })).status, 401);
  });
  it("the simulator script works as described", async () => {
    const id = await bill(1), r = await ask(id, price());
    const out = await promisify(execFile)(process.execPath, [path.resolve(import.meta.dirname, "../scripts/simulate-payment.mjs"), "--url", srv.base, "--code", A.code, "--amount", String(price()), "--account", payCode(r.id), "--times", "2"], { env: { ...process.env, DELVE_KEY: key } });
    assert.match(out.stdout, /settled[\s\S]*repeat/); assert.equal((await order(id)).payments.length, 1);
  });
});

describe("pay match: the till", () => {
  const until = async (e: PosEngine, ok: (v: View) => unknown, what: string) => { for (let i = 0; i < 800; i++) { if (ok(e.view())) return e.view(); await new Promise((r) => setTimeout(r, 10)); } throw new Error(`never reached: ${what}`); };
  const till = async () => {
    const store = new Map<string, string>(), d = { up: true, token: A.cashier };
    const e = new PosEngine({ newId: uuid, now: Date.now, storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) },
      fetch: (async (u: string, i: RequestInit) => { if (!d.up) throw new TypeError("offline"); return fetch(srv.base + u, { ...i, credentials: undefined, cache: undefined, headers: { ...(i.headers as object), authorization: `Bearer ${d.token}` } }); }) as unknown as typeof fetch,
      stream: (url, h) => { let shut = false, seen = 0, s: any; const stop = () => { shut = true; clearInterval(t); s?.close(); }, t = setInterval(() => { if (!d.up) { stop(); h.error(true); return; } while (s && seen < s.events.length) h.change(JSON.stringify(s.events[seen++].data)); }, 10); void openSse(srv, url.replace("/api/v1", ""), d.token).then((x) => { if (shut) return x.close(); s = x; h.open(); }).catch(() => { if (!shut) { stop(); h.error(true); } }); return { close: stop }; } });
    e.start(); await until(e, (v) => v.conn === "live", "live"); return { e, d };
  };
  it("asks without internet, shows the same number the customer types, and closes by itself when the report comes", async () => {
    const { e, d } = await till(), of = (v: View, id: string) => v.orders.find((o) => o.id === id)!;
    d.up = false; const id = e.create({ type: "takeaway", items: [{ productId: chips(), qty: 2 }] }); await until(e, (v) => v.conn === "offline", "offline");
    const rq = e.ask(id, "mpesa", price()); assert.deepEqual([of(e.view(), id).requests!.length, of(e.view(), id).paid, of(e.view(), id).status], [1, 0, "open"]);
    assert.throws(() => e.ask(id, "mpesa", price() + 1), (x) => x instanceof Rejected && x.code === "overpay"); assert.throws(() => e.ask(id, "cash", 1), Rejected);
    e.pay(id, "cash", price()); assert.equal(of(e.view(), id).requests!.length, 1);
    d.up = true; e.wake(); await until(e, (v) => v.pending === 0 && v.conn === "live" && of(v, id).number > 0, "sent"); assert.equal(of(e.view(), id).requests![0].id, rq);
    const was = e.view().money; assert.equal((await notify({ reference: ref(), amount: price(), account: payCode(rq) })).body.outcome, "settled");
    const v = await until(e, (x) => of(x, id).status === "paid" && x.money > was, "paid by itself"); assert.deepEqual([of(v, id).payments.length, of(v, id).requests, v.failed.length], [2, undefined, 0]); e.stop();
  });
  it("a confirmation typed without internet and the report that beat it make one payment; money can be put on a bill", async () => {
    const { e, d } = await till(), id = e.create({ type: "takeaway", items: [{ productId: chips(), qty: 2 }] }), rq = e.ask(id, "mpesa", price()), x = ref(); await until(e, (v) => v.pending === 0, "sent");
    d.up = false; await until(e, (v) => v.conn === "offline", "offline"); e.pay(id, "mpesa", price(), x, rq); await notify({ reference: x, amount: price(), account: payCode(rq) }); d.up = true; e.wake();
    await until(e, (v) => v.pending === 0 && v.conn === "live", "back"); assert.deepEqual([(await order(id)).payments.length, e.view().failed.length], [1, 0]);
    const y = ref(); await notify({ reference: y, amount: price() }); const m = (await e.received())!.waiting.find((z) => z.reference === y)!;
    assert.equal(await e.match(m.id, id), ""); assert.equal(e.view().orders.find((o) => o.id === id)!.status, "paid"); assert.equal(await e.match(m.id, await bill(1)), "money_used"); e.stop();
  });
});
