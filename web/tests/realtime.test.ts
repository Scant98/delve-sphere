/* eslint-disable @typescript-eslint/no-explicit-any */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { cleanup, client, openSse, startServer, type Api, type Server } from "./harness.ts";
import { item, newOrder, tenant, uuid, type Tenant } from "./fixtures.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant;
const WEB = path.resolve(import.meta.dirname, "..");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until20(fn: () => Promise<boolean>) { for (let i = 0; i < 50; i++) { if (await fn()) return; await sleep(100); } throw new Error("stream slots were not released"); }
const pay = (t: string, orderId: string, body: Record<string, unknown>) => api.post(`/orders/${orderId}/payments`, t, { id: uuid(), ...body });
const errCode = (r: { status: number; body: any }, status: number, code: string) => { assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.error, code); };

before(async () => {
  srv = await startServer("a");
  api = client(srv);
  A = await tenant(api, "restaurant", "Live A");
  B = await tenant(api, "restaurant", "Live B");
}, { timeout: 300_000 });
after(() => cleanup(srv));

type State = Record<string, Map<string, any>>;
const fromSnapshot = (s: any): State => ({
  order: new Map(s.orders.map((o: any) => [o.id, o])), product: new Map(s.products.map((o: any) => [o.id, o])),
  category: new Map(s.categories.map((o: any) => [o.id, o])), table: new Map(s.tables.map((o: any) => [o.id, o])),
  staff: new Map(s.staff.map((o: any) => [o.id, o])), business: new Map([[s.business.id, s.business]]),
});
const apply = (st: State, events: any[]) => {
  for (const e of events) {
    if (e.type.endsWith(".deleted")) st[e.entity].delete(e.id); else st[e.entity].set(e.id, e.data);
  }
  return st;
};
const sorted = (m: Map<string, any>) => [...m.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
async function eventsSince(token: string, since: number) {
  const out: any[] = []; let cur = since;
  for (;;) {
    const r = await api.get(`/events?since=${cur}&format=json`, token);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    out.push(...r.body.events);
    if (r.body.events.length < 500) return { events: out, seq: r.body.seq as number };
    cur = r.body.seq;
  }
}

describe("snapshot + events consistency", () => {
  it("snapshot.seq is consistent: snapshot + events(since seq) reproduces the final state, even under concurrent writes", async () => {
    const t = await tenant(api, "restaurant", "Consistency Co");
    const s0 = (await api.get("/snapshot", t.owner)).body;
    // a stream of writers (orders, items, kitchen, payments, voids, catalog, staff, business) racing with snapshots
    const writers = (async () => {
      await Promise.all(Array.from({ length: 6 }, async (_, i) => {
        const o = await newOrder(api, t, t.waiter, [item(t, "Chips Kuku"), item(t, "Soda")], { type: "takeaway", tableId: undefined });
        await api.post(`/orders/${o.id}/send`, t.waiter);
        const chips = (await api.get(`/orders/${o.id}`, t.kitchen)).body.items[0];
        await api.post(`/orders/${o.id}/items/${chips.id}/status`, t.kitchen, { status: "ready" });
        if (i % 3 === 0) await api.post(`/orders/${o.id}/void`, t.manager, {});
        else { await api.post(`/orders/${o.id}/bill`, t.waiter); await pay(t.cashier, o.id, { method: "cash", amount: 9500 }); }
        await api.put(`/categories/${uuid()}`, t.manager, { name: `Cat ${i}` });
      }));
      await api.patch("/business", t.owner, { address: "Posta" });
      await api.put(`/staff/${uuid()}`, t.owner, { name: "Late", username: `late${Date.now() % 100000}`, role: "cashier", pin: "1234" });
    })();
    const mids: any[] = [];
    while (!(await Promise.race([writers.then(() => true), sleep(30).then(() => false)]))) mids.push((await api.get("/snapshot", t.owner)).body);
    await writers;
    const final = (await api.get("/snapshot", t.owner)).body;
    assert.ok(mids.length >= 2, "expected snapshots taken mid-flight");
    for (const s of [s0, ...mids]) {
      const { events, seq } = await eventsSince(t.owner, s.seq);
      assert.ok(events.every((e) => e.seq > s.seq));
      assert.deepEqual(events.map((e) => e.seq), [...events.map((e) => e.seq)].sort((a, b) => a - b));
      assert.ok(seq <= final.seq + 0 || seq === final.seq);
      const st = apply(fromSnapshot(s), events);
      for (const k of ["order", "product", "category", "table", "staff", "business"]) assert.deepEqual(sorted(st[k]), sorted(fromSnapshot(final)[k]), `entity ${k} diverged from snapshot at seq ${s.seq}`);
    }
    assert.equal(final.orders.length, 6);
    // orders carry their own money consistently
    for (const o of final.orders) assert.equal(o.total, o.items.filter((i: any) => !i.voided).reduce((a: number, i: any) => a + i.qty * i.unitPrice, 0));
  });

  it("non-managers only receive their own staff records; everyone gets business-scoped events only", async () => {
    const t = await tenant(api, "restaurant", "Scope Co");
    const since = (await api.get("/snapshot", t.owner)).body.seq;
    ok(await api.put(`/staff/${uuid()}`, t.owner, { name: "N", username: "nnnn", role: "cashier", pin: "1234" }), 201);
    ok(await api.put(`/categories/${uuid()}`, t.owner, { name: "C" }), 201);
    const w = (await eventsSince(t.waiter, since)).events, m = (await eventsSince(t.manager, since)).events;
    assert.ok(m.some((e) => e.entity === "staff")); assert.ok(!w.some((e) => e.entity === "staff"));
    assert.ok(w.some((e) => e.entity === "category"));
    const snap = (await api.get("/snapshot", t.waiter)).body;
    assert.equal(snap.staff.length, 1); assert.equal(snap.staff[0].username, "waiter");
    assert.equal((await api.get("/snapshot", t.manager)).body.staff.length > 3, true);
  });
});
function ok(r: { status: number; body: any }, status = 200) { assert.equal(r.status, status, JSON.stringify(r.body)); }

describe("SSE", () => {
  it("delivers a mutation within 1s, in SSE format (id/event/data/retry), scoped to the caller's business", async () => {
    const sa = await openSse(srv, "/events", A.waiter), sb = await openSse(srv, "/events", B.owner);
    assert.equal(sa.status, 200);
    const res = await fetch(`${srv.base}/api/v1/events`, { headers: { authorization: `Bearer ${A.owner}` } });
    assert.match(res.headers.get("content-type") ?? "", /^text\/event-stream/);
    assert.match(res.headers.get("cache-control") ?? "", /no-cache/);
    assert.equal(res.headers.get("content-encoding"), null);
    const reader = res.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    assert.match(first, /^retry: 3000\n\n/);
    const t0 = Date.now();
    const o = await newOrder(api, A, A.waiter, [item(A, "Soda")]);
    const ev = await sa.waitFor((e) => e.data.id === o.id && e.data.action === "created", 1000);
    assert.ok(Date.now() - t0 < 1000, `latency ${Date.now() - t0}ms`);
    assert.equal(ev.event, "change"); assert.equal(ev.id, String(ev.data.seq));
    assert.equal(ev.data.type, "order.upserted"); assert.equal(ev.data.entity, "order"); assert.equal(ev.data.data.id, o.id); assert.equal(ev.data.data.total, 1500);
    assert.equal(typeof ev.data.at, "number");
    // paying emits action "paid" with the full order
    ok(await pay(A.cashier, o.id, { method: "cash", amount: 1500 }), 201);
    const paid = await sa.waitFor((e) => e.data.id === o.id && e.data.action === "paid", 1000);
    assert.equal(paid.data.data.status, "paid"); assert.ok(paid.data.data.receiptNo > 0);
    // tenant B's stream saw none of it; then B's own mutation reaches only B
    await sleep(300);
    assert.equal(sb.events.length, 0);
    const bo = await newOrder(api, B, B.waiter, [item(B, "Soda")]);
    await sb.waitFor((e) => e.data.id === bo.id, 1000);
    await sleep(300);
    assert.ok(!sa.events.some((e) => e.data.id === bo.id));
    assert.ok(sa.events.every((e) => !JSON.stringify(e).includes(B.businessId)));
    await reader.cancel(); sa.close(); sb.close();
  });

  it("resumes from Last-Event-ID without gaps or duplicates (Last-Event-ID beats ?since=)", async () => {
    const since = (await api.get("/snapshot", A.owner)).body.seq;
    const s1 = await openSse(srv, `/events?since=${since}`, A.owner);
    const live: string[] = [];
    for (let i = 0; i < 3; i++) live.push((await newOrder(api, A, A.waiter, [item(A, "Soda")])).id);
    await s1.waitFor((e) => e.data.id === live[2]);
    const lastSeen = s1.events.at(-1)!.id;
    s1.close(); await sleep(100);
    const missed: string[] = [];
    for (let i = 0; i < 4; i++) missed.push((await newOrder(api, A, A.waiter, [item(A, "Maji")])).id);
    const s2 = await openSse(srv, `/events?since=${since}`, A.owner, { "Last-Event-ID": lastSeen });
    await s2.waitFor((e) => e.data.id === missed[3]);
    const live2 = (await newOrder(api, A, A.waiter, [item(A, "Soda")])).id;
    await s2.waitFor((e) => e.data.id === live2);
    await sleep(200);
    const ids2 = s2.events.map((e) => e.data.id);
    assert.deepEqual(ids2, [...missed, live2]);                                  // exactly the missed ones, in order, then live
    assert.ok(s2.events.every((e) => Number(e.id) > Number(lastSeen)));
    assert.equal(new Set(s2.events.map((e) => e.id)).size, s2.events.length);
    // a plain ?since= replay equals the JSON feed, in order
    const s3 = await openSse(srv, `/events?since=${since}`, A.owner);
    const json = (await eventsSince(A.owner, since)).events;
    await s3.waitFor((e) => e.id === String(json.at(-1).seq));
    assert.deepEqual(s3.events.map((e) => Number(e.id)), json.map((e: any) => e.seq));
    s2.close(); s3.close();
  });

  it("JSON mode returns {events, seq}; seq advances to the head when caught up", async () => {
    const head = (await api.get("/snapshot", A.owner)).body.seq;
    const r = await api.get(`/events?since=${head}`, A.owner, { accept: "application/json" });
    ok(r); assert.deepEqual(r.body, { events: [], seq: head });
    const o = await newOrder(api, A, A.waiter, []);
    const r2 = await api.get(`/events?since=${head}&format=json`, A.owner);
    assert.equal(r2.body.events.length, 1); assert.equal(r2.body.events[0].id, o.id); assert.equal(r2.body.events[0].action, "created"); assert.equal(r2.body.seq, r2.body.events[0].seq);
    errCode(await api.get("/events?since=-1&format=json", A.owner), 400, "invalid");
    errCode(await api.get("/events?since=abc&format=json", A.owner), 400, "invalid");
    errCode(await api.get("/events?format=json"), 401, "unauthorized");
  });

  it("410 gone when the cursor is in the future (db was reset) — JSON, SSE and Last-Event-ID", async () => {
    errCode(await api.get("/events?since=99999999&format=json", A.owner), 410, "gone");
    const r = await fetch(`${srv.base}/api/v1/events?since=99999999`, { headers: { authorization: `Bearer ${A.owner}` } });
    assert.equal(r.status, 410); assert.equal((await r.json()).error, "gone");
    errCode(await api.get("/events?format=json", A.owner, { "last-event-id": "99999999" }), 410, "gone");
  });

  it("closed streams release their resources; heartbeat pings; logout ends the stream", async () => {
    const base = (await api.get("/health")).body.listeners as number;
    const streams = await Promise.all(Array.from({ length: 12 }, () => openSse(srv, "/events", A.owner)));
    await sleep(200);
    assert.equal((await api.get("/health")).body.listeners, base + 12);
    streams.forEach((s) => s.close());
    for (let i = 0; i < 30 && (await api.get("/health")).body.listeners !== base; i++) await sleep(100);
    assert.equal((await api.get("/health")).body.listeners, base, "listeners leaked after client abort");

    const tok = (await api.login(A.code, "cashier", "654321")).body.token;
    const alive = await openSse(srv, "/events", A.owner), doomed = await openSse(srv, "/events", tok);
    await sleep(200);
    ok(await api.post("/auth/logout", tok));
    const t0 = Date.now();
    while (Date.now() - t0 < 20_000 && !(alive.comments.includes(": ping") && doomed.done)) await sleep(250);
    assert.ok(alive.comments.includes(": ping"), "no heartbeat within 20s");
    assert.equal(doomed.done, true, "stream of a logged-out session was not closed");
    assert.equal(alive.done, false);
    alive.close();
  });

  it("caps concurrent streams per user (20) and frees slots when they close", async () => {
    const tok = (await api.login(B.code, "kitchen", "654321")).body.token;
    const open = await Promise.all(Array.from({ length: 20 }, () => openSse(srv, "/events", tok)));
    assert.ok(open.every((s) => s.status === 200));
    const r = await fetch(`${srv.base}/api/v1/events`, { headers: { authorization: `Bearer ${tok}` } });
    assert.equal(r.status, 429); assert.equal((await r.json()).error, "rate_limited");
    open.forEach((s) => s.close());
    await until20(async () => (await fetch(`${srv.base}/api/v1/events`, { headers: { authorization: `Bearer ${tok}` } }).then(async (x) => { x.body?.cancel(); return x.status; })) === 200);
  });

  it("events written by ANOTHER process (seed/CLI) still reach live streams (poll fallback)", async () => {
    process.env.DATA_DIR = srv.dataDir;
    const db = await import("../src/server/db.ts");
    const s = await openSse(srv, "/events", A.owner);
    await sleep(200);
    const { byId, inCustomer } = await import("../src/server/platform.ts");
    inCustomer(byId(A.businessId)!, () => db.tx(() => { db.emit(A.businessId, "category", uuid(), { id: "x", name: "From CLI", sort: 0 }); }));
    await s.waitFor((e) => e.data.data?.name === "From CLI", 5000);
    s.close();
  });
});

describe("seed + provision scripts (cross-process, against the running server's database)", () => {
  const run = (script: string, args: string[] = []) => execFileSync(process.execPath, [path.join(WEB, "scripts", script), ...args], { cwd: WEB, env: { ...process.env, DATA_DIR: srv.dataDir, NODE_ENV: "development" }, encoding: "utf8" });

  it("seed is idempotent and matches SPEC §8", async () => {
    assert.match(run("seed.ts"), /DEMO: created[\s\S]*DUKA: created/);
    assert.match(run("seed.ts"), /DEMO: already exists[\s\S]*DUKA: already exists/);
    const demo = (await api.login("DEMO", "owner", "111111")).body;
    const snap = (await api.get("/snapshot", demo.token)).body;
    assert.equal(snap.business.tin, "123-456-789"); assert.equal(snap.business.vatRatePercent, 18);
    assert.deepEqual(snap.staff.map((s: any) => [s.username, s.role]).sort(), [["cashier", "cashier"], ["kitchen", "kitchen"], ["manager", "manager"], ["owner", "owner"], ["waiter1", "waiter"], ["waiter2", "waiter"]]);
    assert.equal(snap.tables.length, 8);
    assert.deepEqual(snap.tables.map((t: any) => t.zone).sort(), ["Ndani", "Ndani", "Ndani", "Ndani", "Ndani", "Ndani", "Nje", "Nje"]);
    assert.equal(snap.products.length, 12); assert.equal(snap.categories.length, 3);
    const p = (n: string) => snap.products.find((x: any) => x.name === n);
    assert.equal(p("Samaki Choma").price, 15000); assert.equal(p("Kilimanjaro Lager").needsPrep, false); assert.equal(p("Chai ya Maziwa").needsPrep, true);
    for (const [u, pin] of [["manager", "222222"], ["cashier", "333333"], ["waiter1", "444444"], ["waiter2", "555555"], ["kitchen", "666666"]]) assert.equal((await api.login("DEMO", u, pin)).status, 200, u);
    const duka = (await api.login("DUKA", "owner", "111111")).body;
    const ds = (await api.get("/snapshot", duka.token)).body;
    assert.equal(ds.business.vertical, "retail"); assert.equal(ds.tables.length, 0); assert.equal(ds.products.length, 5);
  });

  it("provision CLI creates a business that can log in", async () => {
    const out = run("provision.ts", ["--name", "Mama Lishe", "--vertical", "restaurant", "--owner-name", "Asha", "--username", "asha", "--pin", "424242", "--sample"]);
    const code = out.match(/Business code: ([A-Z0-9]{6})/)![1];
    const l = await api.login(code, "asha", "424242");
    ok(l); assert.equal(l.body.business.name, "Mama Lishe");
    assert.equal((await api.get("/snapshot", l.body.token)).body.products.length, 12);
    assert.throws(() => run("provision.ts", ["--name", "X", "--pin", "12"]), /Command failed/);
  });
});

describe("retention", () => {
  it("events older than 7 days are pruned and cursors before the prune point get 410 (checked last: moves the retention horizon)", async () => {
    process.env.DATA_DIR = srv.dataDir;
    const db = await import("../src/server/db.ts");
    const { maintenance } = await import("../src/server/webhooks.ts");
    const before = (await api.get("/snapshot", A.owner)).body.seq;
    const { byId, inCustomer } = await import("../src/server/platform.ts");
    inCustomer(byId(A.businessId)!, () => db.tx(() => { db.emit(A.businessId, "category", uuid(), { id: "old", name: "old", sort: 0 }, undefined, Date.now() - 8 * 86400_000); }));
    inCustomer(byId(A.businessId)!, () => maintenance());
    ok(await api.get(`/events?since=${before + 1}&format=json`, A.owner));            // at/after the horizon: fine
    errCode(await api.get("/events?since=0&format=json", A.owner), 410, "gone");      // before it: re-snapshot
    const snap = await api.get("/snapshot", A.owner); ok(snap);
    ok(await api.get(`/events?since=${snap.body.seq}&format=json`, A.owner));
  });
});
