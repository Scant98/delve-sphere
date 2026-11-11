/* eslint-disable @typescript-eslint/no-explicit-any */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer, type Server as Http } from "node:http";
import { cleanup, client, startServer, type Api, type Server } from "./harness.ts";
import { item, newOrder, tenant, uuid, type Tenant } from "./fixtures.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(fn: () => T | Promise<T>, ms = 8000, what = "condition"): Promise<NonNullable<T>> {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v as NonNullable<T>; if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await sleep(50); }
}

// ---- local receiver ----
interface Hit { path: string; headers: Record<string, any>; raw: string; at: number }
let receiver: Http, rport = 0;
const hits: Hit[] = [];
const script: Record<string, number[]> = {};            // path -> queued response statuses (default 200)
before(async () => {
  receiver = createServer((req, res) => {
    let raw = ""; req.on("data", (c) => { raw += c; });
    req.on("end", () => {
      const path = req.url!.split("?")[0];
      hits.push({ path: req.url!, headers: req.headers, raw, at: Date.now() });
      if (path === "/hang") return;                                       // never answer
      if (path === "/redir") { res.writeHead(302, { Location: `http://127.0.0.1:${rport}/followed` }); return res.end(); }
      res.writeHead(script[path]?.shift() ?? 200); res.end("ok");
    });
  });
  await new Promise<void>((r) => receiver.listen(0, "127.0.0.1", r));
  rport = (receiver.address() as { port: number }).port;
});
after(() => receiver.close());
const url = (p: string) => `http://127.0.0.1:${rport}${p}`;
const hitsFor = (p: string) => hits.filter((h) => h.path === p);

// receiver-side verification, exactly as documented in docs/API.md
const verify = (secret: string, h: Hit) => {
  const ts = h.headers["x-delve-timestamp"] as string;
  const want = "sha256=" + createHmac("sha256", secret).update(`${ts}.${h.raw}`).digest("hex");
  return want === h.headers["x-delve-signature"];
};

describe("outbound webhooks (private receivers allowed on this server)", () => {
  let srv: Server, api: Api, T: Tenant;
  const env = { ALLOW_PRIVATE_WEBHOOKS: "1", ALLOW_INSECURE_WEBHOOKS: "1", WEBHOOK_BACKOFF_MS: "400,800", WEBHOOK_TIMEOUT_MS: "1500" };
  const mk = async (p: string, events?: string[], tok = T.owner) => {
    const r = await api.post("/webhooks", tok, { url: url(p), ...(events ? { events } : {}) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body as { id: string; secret: string; events: string[] };
  };
  const deliveries = async (id: string) => (await api.get(`/webhooks/${id}/deliveries`, T.owner)).body as any[];

  before(async () => { srv = await startServer("b", env); api = client(srv); T = await tenant(api, "restaurant", "Hook Co"); }, { timeout: 300_000 });
  after(() => cleanup(srv));

  it("create returns the secret once; list/deliveries never show it; roles and tenancy enforced", async () => {
    const w = await mk("/never", ["order.upserted:paid"]);
    assert.match(w.secret, /^[0-9a-f]{64}$/); assert.deepEqual(w.events, ["order.upserted:paid"]);
    const list = await api.get("/webhooks", T.owner);
    assert.equal(list.status, 200); assert.equal(list.body.length, 1);
    assert.equal(list.body[0].secret, undefined); assert.equal(JSON.stringify(list.body).includes(w.secret), false);
    assert.equal((await api.post("/webhooks", T.waiter, { url: url("/x") })).status, 403);
    assert.equal((await api.get("/webhooks", T.cashier)).status, 403);
    assert.equal((await api.post("/webhooks", T.manager, { url: url("/x2"), events: ["*"] })).status, 201);
    assert.equal((await api.post("/webhooks", T.owner, { url: url("/x"), events: ["bogus"] })).status, 400);
    assert.equal((await api.post("/webhooks", T.owner, { url: url("/x"), events: [] })).status, 400);
    const other = await tenant(api, "retail", "Other Hook Co");
    assert.equal((await api.get(`/webhooks/${w.id}/deliveries`, other.owner)).status, 404);
    assert.equal((await api.del(`/webhooks/${w.id}`, other.owner)).status, 404);
    assert.equal((await api.get("/webhooks", other.owner)).body.length, 0);
    for (const x of (await api.get("/webhooks", T.owner)).body) assert.equal((await api.del(`/webhooks/${x.id}`, T.owner)).status, 200);
    assert.equal((await api.get("/webhooks", T.owner)).body.length, 0);
  });

  it("delivers matching events with a valid HMAC signature, correct headers and body; filters by type:action", async () => {
    const w = await mk("/paid", ["order.upserted:paid"]);
    const o = await newOrder(api, T, T.waiter, [item(T, "Pilau")]);
    await api.post(`/orders/${o.id}/payments`, T.cashier, { id: uuid(), method: "cash", amount: 6000 });
    const h = await until(() => hitsFor("/paid")[0], 5000, "paid webhook");
    await sleep(500);
    assert.equal(hitsFor("/paid").length, 1, "only the :paid action should be delivered, exactly once");
    assert.equal(h.headers["x-delve-event"], "order.upserted");
    assert.equal(h.headers["user-agent"], "DELVE-POS/1");
    assert.match(h.headers["content-type"], /application\/json/);
    assert.ok(Math.abs(Number(h.headers["x-delve-timestamp"]) - Date.now()) < 10_000);
    assert.match(h.headers["x-delve-signature"], /^sha256=[0-9a-f]{64}$/);
    assert.ok(verify(w.secret, h), "signature must verify with the secret over `${timestamp}.${rawBody}`");
    assert.equal(createHmac("sha256", "wrong").update(`${h.headers["x-delve-timestamp"]}.${h.raw}`).digest("hex") === h.headers["x-delve-signature"].slice(7), false);
    assert.equal(verify(w.secret, { ...h, raw: h.raw.replace("paid", "pAid") }), false);   // tampered body fails
    const body = JSON.parse(h.raw);
    assert.deepEqual(Object.keys(body).sort(), ["action", "at", "businessId", "data", "id", "seq", "type"]);
    assert.equal(body.id, `evt_${body.seq}`); assert.equal(body.type, "order.upserted"); assert.equal(body.action, "paid");
    assert.equal(body.businessId, T.businessId); assert.equal(body.data.id, o.id); assert.equal(body.data.status, "paid"); assert.ok(body.data.receiptNo > 0);
    assert.equal(h.headers["x-delve-delivery"] !== undefined, true);
    const d = (await until(async () => (await deliveries(w.id)).find((x) => x.status === "delivered"), 4000, "delivered row"));
    assert.equal(d.attempts, 1); assert.equal(d.lastStatus, 200); assert.equal(d.type, "order.upserted"); assert.equal(d.action, "paid");
    assert.equal(JSON.stringify(await deliveries(w.id)).includes(w.secret), false);
    await api.del(`/webhooks/${w.id}`, T.owner);
  });

  it("type-level and wildcard patterns match; non-matching patterns receive nothing", async () => {
    const a = await mk("/m?h=type", ["order.upserted"]), b = await mk("/m?h=star"), c = await mk("/m?h=prod", ["product.deleted"]), d = await mk("/m?h=act", ["order.upserted:voided"]);
    const o = await newOrder(api, T, T.waiter, [item(T, "Soda")]);
    await until(() => hits.some((h) => h.path === "/m?h=type") && hits.some((h) => h.path === "/m?h=star"), 5000, "type+star");
    await sleep(500);
    assert.equal(hitsFor("/m?h=prod").length, 0); assert.equal(hitsFor("/m?h=act").length, 0);
    assert.equal(JSON.parse(hitsFor("/m?h=star")[0].raw).action, "created");
    ok((await api.post(`/orders/${o.id}/void`, T.manager, {})).status);
    await until(() => hitsFor("/m?h=act")[0], 5000, "voided action hook");
    for (const w of [a, b, c, d]) await api.del(`/webhooks/${w.id}`, T.owner);
    function ok(s: number) { assert.equal(s, 200); }
  });

  it("retries after a 500 with the same body/delivery id, then stops (no double send)", async () => {
    script["/flaky"] = [500];
    const w = await mk("/flaky", ["order.upserted:created"]);
    await newOrder(api, T, T.waiter, []);
    await until(() => hitsFor("/flaky").length >= 2, 6000, "retry");
    await sleep(1800);
    const hs = hitsFor("/flaky");
    assert.equal(hs.length, 2, "exactly one retry, nothing after the 2xx");
    assert.equal(hs[0].raw, hs[1].raw); assert.equal(hs[0].headers["x-delve-delivery"], hs[1].headers["x-delve-delivery"]);
    assert.ok(hs[1].at - hs[0].at >= 350, `backoff respected (${hs[1].at - hs[0].at}ms)`);
    assert.ok(verify(w.secret, hs[0]) && verify(w.secret, hs[1]));
    const d = (await deliveries(w.id))[0];
    assert.equal(d.status, "delivered"); assert.equal(d.attempts, 2); assert.equal(d.lastStatus, 200);
    await api.del(`/webhooks/${w.id}`, T.owner);
  });

  it("gives up after the backoff schedule is exhausted (status failed, attempts recorded)", async () => {
    script["/dead"] = [500, 500, 500, 500, 500];
    const w = await mk("/dead", ["order.upserted:created"]);
    await newOrder(api, T, T.waiter, []);
    const d = await until(async () => (await deliveries(w.id)).find((x) => x.status === "failed"), 9000, "failed status");
    assert.equal(d.attempts, 3); assert.equal(d.lastStatus, 500);
    await sleep(1200);
    assert.equal(hitsFor("/dead").length, 3);
    await api.del(`/webhooks/${w.id}`, T.owner);
  });

  it("does not follow redirects; a hung receiver is cut off by the timeout", async () => {
    const r = await mk("/redir", ["order.upserted:created"]), h = await mk("/hang", ["order.upserted:created"]);
    await newOrder(api, T, T.waiter, []);
    const dr = await until(async () => (await deliveries(r.id)).find((x) => x.lastStatus === 302), 5000, "302 recorded");
    assert.equal(dr.status, "pending");                       // 3xx is "not 2xx": retried later, never followed
    const dh = await until(async () => (await deliveries(h.id)).find((x) => x.lastError), 6000, "timeout recorded");
    assert.match(dh.lastError, /timeout/i);
    assert.equal(hitsFor("/followed").length, 0);
    for (const w of [r, h]) await api.del(`/webhooks/${w.id}`, T.owner);
  });

  it("deleted webhooks stop receiving events", async () => {
    const w = await mk("/gone", ["*"]);
    await newOrder(api, T, T.waiter, []);
    await until(() => hitsFor("/gone")[0], 5000, "first delivery");
    assert.equal((await api.del(`/webhooks/${w.id}`, T.owner)).status, 200);
    const n = hitsFor("/gone").length;
    await newOrder(api, T, T.waiter, []);
    await sleep(1500);
    assert.equal(hitsFor("/gone").length, n);
  });

  it("pending deliveries survive a server restart and are retried without any new API traffic", async () => {
    script["/restart"] = [500, 500, 500, 500];
    const w = await mk("/restart", ["order.upserted:created"]);
    const o = await newOrder(api, T, T.waiter, []);
    await until(() => hitsFor("/restart")[0], 5000, "first (failing) attempt");
    await srv.stop();
    script["/restart"] = [];                                   // receiver is healthy again
    const before = hitsFor("/restart").length;
    await srv.restart();                                       // boot polls /health only: no API request starts the worker
    await until(() => hitsFor("/restart").length > before, 15_000, "retry after restart");
    const last = hitsFor("/restart").at(-1)!;
    assert.equal(JSON.parse(last.raw).data.id, o.id);
    assert.ok(verify(w.secret, last));
    api = client(srv);
    const T2 = (await api.login(T.code, "boss", "123456")).body.token;
    const d = await until(async () => ((await api.get(`/webhooks/${w.id}/deliveries`, T2)).body as any[]).find((x) => x.status === "delivered"), 6000, "delivered after restart");
    assert.ok(d.attempts >= 2);
    await api.del(`/webhooks/${w.id}`, T2);
  });
});

describe("SSRF guard (private receivers NOT allowed — default config)", () => {
  let srv: Server, api: Api, T: Tenant;
  before(async () => { srv = await startServer("a", { ALLOW_PRIVATE_WEBHOOKS: "", ALLOW_INSECURE_WEBHOOKS: "" }); api = client(srv); T = await tenant(api, "restaurant", "Ssrf Co"); }, { timeout: 300_000 });
  after(() => cleanup(srv));

  it("rejects loopback, link-local/metadata, private, unspecified, IPv6 and odd URLs at creation", async () => {
    const bad = [
      "http://127.0.0.1/hook", "http://127.0.0.1:8080/hook", "https://127.1.2.3/", "http://localhost/hook", "http://localhost:3000/",
      "http://169.254.169.254/latest/meta-data/", "https://169.254.169.254/", "http://10.0.0.5/", "https://10.255.255.255/", "http://172.16.0.1/", "http://172.31.255.1/", "http://192.168.1.1/",
      "http://100.64.0.1/", "http://0.0.0.0/", "http://[::1]/", "https://[::1]/", "http://[::ffff:127.0.0.1]/", "http://[fe80::1]/", "http://[fd00::1]/", "http://[::ffff:10.0.0.1]/",
      "http://2130706433/", "http://0x7f.0.0.1/", "http://127.1/", "http://metadata.google.internal.localhost/",
      "ftp://example.com/", "file:///etc/passwd", "javascript:alert(1)", "http://user:pass@example.com/", "not a url", "https://",
    ];
    for (const u of bad) {
      const r = await api.post("/webhooks", T.owner, { url: u });
      assert.equal(r.status, 422, `${u} should be rejected, got ${r.status} ${JSON.stringify(r.body)}`);
      assert.equal(r.body.error, "invalid");
    }
    assert.equal((await api.get("/webhooks", T.owner)).body.length, 0);
  });
});
