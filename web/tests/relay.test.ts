/* eslint-disable @typescript-eslint/no-explicit-any */
// Offline shift: the café's local relay (relay/relay.mjs) between real till engines and the real server, with the internet and the local network failing separately.
import { after, afterEach, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { cleanup, client, openSse, startServer, type Api, type Server, type Sse } from "./harness.ts";
import { tenant, uuid, type Tenant } from "./fixtures.ts";
import { PosEngine, type View } from "../src/lib/pos/engine.ts";
import { onBoard, Rejected } from "../src/lib/pos/ops.ts";
import { isRelayUrl } from "../src/lib/relay.ts";
import { readPass, startRelay } from "../../relay/relay.mjs";

const ORIGIN = "https://pos.test", dirs: string[] = [];
let srv: Server, api: Api, A: Tenant, relay: any, secret = "", dir = "";
const box = (d = dir, port = relay?.port ?? 0) => startRelay({ secret, origin: ORIGIN, dir: d, port, host: "127.0.0.1" });
const newDir = () => { const d = mkdtempSync(path.join(tmpdir(), "delve-relay-")); dirs.push(d); return d; };
before(async () => {
  srv = await startServer("a"); api = client(srv); A = await tenant(api, "restaurant", "Relay A");
  // The key is made by the server, so the box starts first on a free port with a stand-in.
  secret = "x".repeat(40); dir = newDir(); relay = await box(dir, 0);
  const r = await api.put("/relay", A.owner, { url: `http://127.0.0.1:${relay.port}` });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const port = relay.port; await relay.stop(); secret = r.body.secret; relay = await box(dir, port);
}, { timeout: 300_000 });
after(async () => { await relay?.stop(); await cleanup(srv); dirs.forEach((d) => rmSync(d, { recursive: true, force: true })); });

const made: Device[] = [];
afterEach(() => { made.splice(0).forEach((d) => d.engine.stop()); });
class Device {
  constructor() { made.push(this); }
  store = new Map<string, string>(); cloud = true; lan = true; lost = false; full = false; token = ""; sent: string[] = [];
  ip = `10.201.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`; cuts = new Set<() => void>();
  engine = this.boot();
  boot(): PosEngine {
    const go = async (url: string, init: RequestInit) => {
      const local = url.startsWith("http"), up = () => (local ? this.lan : this.cloud);
      if (!up()) throw new TypeError("no network");
      const cut = new AbortController(), stop = () => cut.abort(), sig = AbortSignal.any([cut.signal, init.signal!]);
      if (local) this.cuts.add(stop);
      try {
        if (local) { const r = await fetch(url, { ...init, signal: sig, cache: undefined, credentials: undefined, headers: { ...(init.headers as object), origin: ORIGIN } }); const t = await r.text(); if (!up()) throw new TypeError("no network"); return new Response(t, { status: r.status }); }
        const p = url.replace("/api/v1", "");
        if (init.method !== "GET" && !p.startsWith("/auth")) this.sent.push(`${init.method} ${p}`);
        const r = await fetch(srv.base + url, { method: init.method, body: init.body, headers: { ...(init.headers as object), "x-forwarded-for": this.ip, ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) } });
        const t = await r.text();
        if (p === "/auth/login" && r.ok) this.token = JSON.parse(t).token;
        if (this.lost && init.method !== "GET") throw new TypeError("connection reset");
        return new Response(t || null, { status: r.status });
      } finally { this.cuts.delete(stop); }
    };
    return this.engine = new PosEngine({
      fetch: go as unknown as typeof fetch, newId: uuid, now: Date.now,
      storage: { getItem: (k) => this.store.get(k) ?? null, setItem: (k, v) => { if (this.full) throw new Error("QuotaExceededError"); this.store.set(k, v); }, removeItem: (k) => void this.store.delete(k) },
      stream: (url, on) => {
        let shut = false, sse: Sse | undefined, seen = 0;
        const stop = () => { shut = true; clearInterval(beat); sse?.close(); };
        const beat = setInterval(() => { if (!this.cloud) { stop(); on.error(true); return; } while (sse && seen < sse.events.length) on.change(JSON.stringify(sse.events[seen++].data)); }, 10);
        if (this.cloud) void openSse(srv, url.replace("/api/v1", ""), this.token).then((s) => { if (shut) return s.close(); sse = s; if (s.status === 200) on.open(); else { stop(); on.error(true); } }).catch(() => { if (!shut) { stop(); on.error(true); } });
        return { close: stop };
      },
    });
  }
  net(cloud: boolean, lan: boolean) { this.cloud = cloud; this.lan = lan; if (!lan) this.cuts.forEach((f) => f()); if (cloud || lan) this.engine.wake(); }
  reopen() { this.engine.stop(); const e = this.boot(); e.start(); return e; }
}
async function until(d: Device, ok: (v: View) => unknown, what: string) { for (let i = 0; i < 1200; i++) { if (ok(d.engine.view())) return d.engine.view(); await new Promise((r) => setTimeout(r, 10)); } const v = d.engine.view(); throw new Error(`never reached: ${what} ${JSON.stringify({ conn: v.conn, local: v.local, pending: v.pending, failed: v.failed, trails: v.trails, waits: v.waits, orders: v.orders.slice(-3) }).slice(0, 2500)}`); }
async function signedIn(who: string) { const d = new Device(); d.engine.start(); await until(d, (v) => v.phase === "signin", "sign-in"); assert.equal(await d.engine.login(A.code, who, "654321"), "ok"); await until(d, (v) => v.conn === "live" && v.local === "live", "both networks"); return d; }
const crew = (...who: string[]) => Promise.all(who.map(signedIn));
const outage = async (l: Device[], lan = true) => { l.forEach((d) => d.net(false, lan)); await Promise.all(l.map((d) => until(d, (v) => v.conn === "offline" && (lan ? v.local === "live" : v.local !== "live"), "outage"))); };
const rest = async (l: Device[]) => { l.forEach((d) => d.net(true, true)); for (const d of l) { await until(d, (v) => v.conn === "live" && v.local === "live" && v.pending === 0 && !Object.keys(v.waits).length, "all sent"); assert.deepEqual(d.engine.view().failed, []); } };
const find = (v: View, id: string) => v.orders.find((o) => o.id === id);
const tickets = (v: View, id: string) => { const o = find(v, id); return o ? onBoard(o, Date.now()) : []; };
const server = async (id: string) => (await api.get(`/orders/${id}`, A.owner)).body;
const chips = (qty = 1) => ({ productId: A.product["Chips Kuku"].id, qty }), soda = (qty = 1) => ({ productId: A.product.Soda.id, qty });
const end = (l: Device[]) => l.forEach((d) => d.engine.stop());
const order = (d: Device) => { const id = d.engine.create({ type: "dine_in", tableId: A.tableId, items: [chips(2), soda()] }); d.engine.sendToKitchen(id); return id; };

describe("offline shift: the kitchen gets orders without internet", () => {
  it("shows the three states apart, cooks and serves, and the server gets one order", async () => {
    const [w, k] = await crew("waiter", "kitchen"); k.engine.kitchen(true);
    await outage([w, k]);
    const id = order(w);
    assert.deepEqual(w.engine.view().trails[id], { food: true, kitchen: "no", cloud: false, at: w.engine.view().trails[id] && (w.engine.view().trails[id] as any).at });
    const seen = await until(k, (v) => tickets(v, id).length === 1, "ticket in the kitchen");
    assert.equal(tickets(seen, id)[0].qty, 2); assert.equal(find(seen, id)!.staffName, "waiter"); assert.equal(find(seen, id)!.number, 0);
    await until(w, (v) => v.trails[id]?.kitchen === "got" && !v.trails[id].cloud, "received by the kitchen");
    const item = tickets(seen, id)[0].id;
    k.engine.status(id, item, "preparing"); k.engine.status(id, item, "ready");
    await until(w, (v) => tickets(v, id)[0]?.status === "ready", "ready on the waiter's phone");
    w.engine.status(id, item, "served"); w.engine.bill(id);
    await until(k, (v) => find(v, id)?.status === "billing", "served and billed");
    // The kitchen comes back first: its steps wait for the order they belong to.
    k.net(true, true); await until(k, (v) => v.conn === "live", "kitchen online"); await new Promise((r) => setTimeout(r, 400));
    assert.equal(k.engine.view().failed.length, 0); assert.ok(!k.sent.length); assert.equal(k.engine.view().waits[id], "waiter");
    await rest([w, k]);
    const o = await server(id);
    assert.equal(o.status, "billing"); assert.equal(o.items.length, 2); assert.ok(o.items.every((i: any) => i.status === "served"));
    for (const d of [w, k]) assert.equal((await until(d, (v) => find(v, id)?.number === o.number, "same order")).orders.filter((x) => x.id === id).length, 1);
    assert.deepEqual([w.engine.view().trails[id].cloud, w.engine.view().trails[id].kitchen], [true, "got"]);
    assert.equal(w.sent.filter((s) => s === "POST /orders").length, 1); end([w, k]);
  });
  it("with both networks down the order waits on the phone, also when the app is closed, and then reaches the kitchen once", async () => {
    const [w, k] = await crew("waiter", "kitchen"); k.engine.kitchen(true);
    await outage([w, k], false);
    const id = order(w); w.reopen();
    await until(w, (v) => tickets(v, id).length === 1, "kept"); await new Promise((r) => setTimeout(r, 300));
    assert.equal(tickets(k.engine.view(), id).length, 0); await until(w, (v) => v.trails[id]?.kitchen === "no", "honest");
    w.net(false, true); k.net(false, true);
    await until(k, (v) => tickets(v, id).length === 1, "delivered"); await until(w, (v) => v.trails[id]?.kitchen === "got", "received");
    k.reopen(); k.engine.kitchen(true); await until(k, (v) => tickets(v, id).length === 1, "still there after the kitchen screen restarts");
    await rest([w, k]);
    assert.equal(tickets(k.engine.view(), id).length, 1); assert.equal((await server(id)).items.length, 2); end([w, k]);
  });
  it("an answer lost on a bad line changes nothing", async () => {
    const [w, k] = await crew("waiter", "kitchen"); k.engine.kitchen(true); w.lost = true;
    const id = order(w);
    await until(k, (v) => tickets(v, id).length === 1, "ticket");
    w.lost = false; await rest([w, k]); assert.equal((await server(id)).items.length, 2); assert.equal(tickets(k.engine.view(), id).length, 1); end([w, k]);
  });
  it("only a kitchen screen that kept the order counts as received", async () => {
    const [w, k, c] = await crew("waiter", "kitchen", "cashier"); await outage([w, k, c]);
    const id = order(w);
    await until(c, (v) => find(v, id), "at the counter"); await until(k, (v) => find(v, id), "at a closed kitchen screen");
    await new Promise((r) => setTimeout(r, 300)); assert.equal(w.engine.view().trails[id].kitchen, "no");
    k.full = true; k.engine.kitchen(true); await new Promise((r) => setTimeout(r, 300)); assert.equal(w.engine.view().trails[id].kitchen, "no");
    k.full = false; k.engine.kitchen(true); await until(w, (v) => v.trails[id].kitchen === "got", "received"); await rest([w, k, c]); end([w, k, c]);
  });
});

describe("offline shift: money", () => {
  it("the counter takes payment for a waiter's order without internet; the payment never arrives before its order, and is posted once", async () => {
    const [w, c, m] = await crew("waiter", "cashier", "manager"); await outage([w, c, m]);
    const id = order(w), bill = (await until(c, (v) => find(v, id)?.items.some((i) => i.status === "new"), "bill at the counter")).orders.find((o) => o.id === id)!;
    c.engine.pay(id, "cash", 5000); c.engine.pay(id, "mpesa", bill.total - 5000, "QX9");
    await until(w, (v) => find(v, id)?.status === "paid", "the waiter sees it is paid");
    assert.throws(() => w.engine.add(id, A.product.Soda.id), (e) => e instanceof Rejected && e.code === "order_closed");
    c.net(true, true); await until(c, (v) => v.conn === "live", "counter online"); await new Promise((r) => setTimeout(r, 300)); assert.equal(c.engine.view().pending, 2);
    await rest([w, c, m]);
    const o = await server(id); assert.equal(o.status, "paid"); assert.equal(o.payments.length, 2); assert.equal(o.paid, o.total); assert.ok(o.receiptNo); end([w, c, m]);
  });
  it("a broken phone: the cashier sends the order from the counter, and nothing doubles when the phone comes back", async () => {
    const [w, c] = await crew("waiter", "cashier"); await outage([w, c]);
    const id = order(w), total = (await until(c, (v) => find(v, id)?.items.some((i) => i.status === "new"), "at the counter")).orders.find((o) => o.id === id)!.total;
    c.engine.pay(id, "cash", total); await until(w, (v) => find(v, id)?.status === "paid", "paid"); w.net(false, false);
    assert.throws(() => c.engine.take(id), Rejected);   // not without internet
    c.net(true, true); await until(c, (v) => v.conn === "live" && v.waits[id] === "waiter", "waiting for the phone");
    c.engine.take(id); await until(c, (v) => v.pending === 0 && find(v, id)?.receiptNo, "sent from the counter");
    await rest([w, c]);
    const o = await server(id); assert.equal(o.items.length, 2); assert.equal(o.payments.length, 1); assert.equal(o.status, "paid"); end([w, c]);
  });
  it("what the server refuses disappears from the other screens", async () => {
    const [w, k, m] = await crew("waiter", "kitchen", "manager"); await outage([w, k]);
    const id = order(w); await until(k, (v) => tickets(v, id).length === 1, "ticket");
    const p = A.product["Chips Kuku"], put = (available: boolean) => api.put(`/products/${p.id}`, A.owner, { categoryId: (m.engine.view().products.find((x) => x.id === p.id))!.categoryId, name: "Chips Kuku", price: p.price, needsPrep: true, available });
    assert.ok((await put(false)).status < 300);
    w.net(true, true); await until(w, (v) => v.failed.length === 2, "refused"); await until(k, (v) => !find(v, id), "taken off the board");
    assert.ok((await put(true)).status < 300); w.engine.retry(id); k.net(true, true); await rest([w, k]); await until(k, (v) => tickets(v, id).length === 1, "back on the board"); end([w, k, m]);
  });
});

describe("offline shift: the box itself", () => {
  const pass = async (t: string) => (await api.get("/snapshot", t)).body.relay;
  const sync = (token: string, b: object = {}, h: object = {}) => once(token, b, h).catch(() => once(token, b, h));   // the first try may meet a connection the restarted box closed
  const once = (token: string, b: object, h: object) => fetch(`http://127.0.0.1:${relay.port}/sync`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}`, origin: ORIGIN, ...h }, body: JSON.stringify({ device: "device-test", since: 0, epoch: "", ops: [], marks: [], ...b }) });
  const op = (t: string, more: object = {}) => ({ id: uuid(), op: { t, orderId: uuid(), ...more } });
  it("keeps its list through a restart and a half-written line; a new box is filled again", async () => {
    const [w, k] = await crew("waiter", "kitchen"); k.engine.kitchen(true); await outage([w, k]);
    const id = order(w); await until(w, (v) => v.trails[id]?.kitchen === "got", "received");
    await relay.stop(); appendFileSync(path.join(dir, "relay.jsonl"), '{"n":99999,"k":"op","id'); relay = await box();
    const late = await signedInLate(); await until(late, (v) => tickets(v, id).length === 1, "from the file");
    await relay.stop(); dir = newDir(); relay = await box(dir);
    const second = order(w); await until(k, (v) => tickets(v, second).length === 1 && tickets(v, id).length === 1, "new box");
    await rest([w, k, late]); end([w, k, late]);
    // A second kitchen screen that is opened during the outage, with what it knew from yesterday.
    async function signedInLate() { await until(k, () => k.store.get("delve_pos")!.includes('"relay":{"url"') && k.store.get("delve_pos")!.includes('"token"'), "saved"); const d = new Device(); d.store = new Map([...k.store].filter(([x]) => x === "delve_pos")); d.token = k.token; d.cloud = false; d.engine.start(); return d; }
  });
  it("lets in only this business's staff, from the till's own page, for what their job allows", async () => {
    const p = await pass(A.waiter), kitchen = await pass(A.kitchen), other = await tenant(api, "restaurant", "Relay B");
    assert.equal((await api.get("/snapshot", other.owner)).body.relay, undefined);
    assert.equal((await sync(p.token)).status, 200);
    assert.equal((await sync(p.token, {}, { origin: "https://elsewhere.test" })).status, 403);
    assert.equal((await sync(p.token.slice(0, -2) + "xx")).status, 401); assert.equal((await sync("")).status, 401);
    assert.equal(readPass(p.token, secret, Date.now() + 4 * 86_400_000), null);
    const forged = `${Buffer.from(JSON.stringify({ staff: uuid(), role: "owner", exp: 1e15 })).toString("base64url")}.${p.token.split(".")[1]}`; assert.equal((await sync(forged)).status, 401);
    const bad = [op("pay", { amount: 1 }), op("void"), op("nonsense"), op("create", { items: "x" })], good = op("send", { skip: [], at: 1 });
    const r = await (await sync(p.token, { ops: [...bad, good, good] })).json(); assert.equal(r.rows.filter((x: any) => x.device === "device-test").length, 1);
    await sync(kitchen.token, { ops: [op("send", { skip: [] })] }); assert.equal((await (await sync(p.token)).json()).rows.filter((x: any) => x.device === "device-test").length, 1);
    assert.equal((await sync(p.token, { ops: "x" })).status, 400); assert.equal((await sync(p.token, { ops: Array(201).fill(good) })).status, 400);
    assert.ok(!readFileSync(path.join(dir, "relay.jsonl"), "utf8").includes(p.token));
  });
  it("only the owner sets it up, the key is shown once, and a new key ends every old pass", async () => {
    const [w] = await crew("waiter");
    for (const t of [A.manager, A.waiter]) assert.equal((await api.put("/relay", t, { url: `http://127.0.0.1:${relay.port}` })).status, 403);
    for (const url of ["https://evil.test", "https://relay.delve.africa.evil.test", "http://x.relay.delve.africa", "https://a.relay.delve.africa/x", "https://u@a.relay.delve.africa"]) assert.ok((await api.put("/relay", A.owner, { url })).status >= 400, url);
    assert.ok(isRelayUrl("https://emwani.relay.delve.africa:8443")); assert.ok(!isRelayUrl("http://127.0.0.1:1"));
    const old = await pass(A.waiter), r = await api.put("/relay", A.owner, { url: `http://127.0.0.1:${relay.port}` });
    assert.ok(!JSON.stringify((await api.get("/snapshot", A.owner)).body).includes(r.body.secret)); assert.ok(!JSON.stringify(r.body.business).includes(r.body.secret));
    await relay.stop(); secret = r.body.secret; relay = await box();
    assert.equal((await sync(old.token)).status, 401); await until(w, (v) => v.local === "live" && v.relay!.v !== old.v, "the till has a new pass");
    assert.equal((await api.del("/relay", A.owner)).status, 200); await until(w, (v) => v.local === "off", "turned off"); end([w]);
  });
});
