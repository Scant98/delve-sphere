/* eslint-disable @typescript-eslint/no-explicit-any */
// Platform admin console API (SPEC §5 "Platform admin").
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { ADMIN_KEY, cleanup, client, openSse, startServer, type Api, type Server } from "./harness.ts";
import { item, newOrder, tenant, uuid, type Tenant } from "./fixtures.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant, cookie: string;
const ok = (r: { status: number; body: any }, status = 200) => assert.equal(r.status, status, JSON.stringify(r.body));
const err = (r: { status: number; body: any }, status: number, code: string) => {
  assert.equal(r.status, status, JSON.stringify(r.body));
  assert.equal(r.body.error, code, JSON.stringify(r.body));
};
const adm = (method: string, p: string, body?: unknown, c = cookie) => api.call(method, `/admin${p}`, { body, headers: c ? { cookie: c } : {} });
const signIn = async () => {
  const r = await api.call("POST", "/admin/login", { body: { key: ADMIN_KEY } });
  ok(r);
  return { res: r, cookie: r.headers.get("set-cookie")!.split(";")[0] };
};
const pay = (t: string, orderId: string, body: Record<string, unknown>) => api.post(`/orders/${orderId}/payments`, t, { id: uuid(), ...body });

before(async () => {
  srv = await startServer("a");
  api = client(srv);
  A = await tenant(api, "restaurant", "Alpha Grill");
  B = await tenant(api, "retail", "Bravo Duka");
  // Alpha: 3,000 paid in cash with 2,000 change + 8,000 by M-Pesa + one order still open. Bravo: 3,000 by card.
  const a1 = await newOrder(api, A, A.waiter, [item(A, "Soda", 2)]);
  ok(await pay(A.cashier, a1.id, { method: "cash", amount: 5000 }), 201);
  const a2 = await newOrder(api, A, A.waiter, [item(A, "Chips Kuku")]);
  ok(await pay(A.cashier, a2.id, { method: "mpesa", amount: 8000, reference: "QK12ABC" }), 201);
  await newOrder(api, A, A.waiter, [item(A, "Pilau")]);
  const b1 = await newOrder(api, B, B.cashier, [item(B, "Sukari 1kg")], { type: "counter", tableId: undefined });
  ok(await pay(B.cashier, b1.id, { method: "card", amount: 3000 }), 201);
  cookie = (await signIn()).cookie;
}, { timeout: 300_000 });
after(() => cleanup(srv));

describe("admin auth", () => {
  it("rejects a wrong key and a missing key", async () => {
    err(await api.call("POST", "/admin/login", { body: { key: "nope" } }), 403, "forbidden");
    err(await api.call("POST", "/admin/login", { body: { key: ADMIN_KEY + "x" } }), 403, "forbidden");
    err(await api.call("POST", "/admin/login", { body: {} }), 400, "invalid");
  });

  it("sets a strict, httpOnly, 12 h cookie and never echoes the key", async () => {
    const { res } = await signIn();
    const c = res.headers.get("set-cookie")!;
    assert.match(c, /^delve_admin=[\w-]{40,}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=43200(; Secure)?$/);   // Secure only on the production build
    if (srv.mode === "start") assert.match(c, /; Secure$/);
    assert.ok(!JSON.stringify(res.body).includes(ADMIN_KEY));
  });

  it("every admin endpoint needs the admin cookie; tenant sessions are not admin sessions (and vice versa)", async () => {
    const calls: [string, string, unknown?][] = [
      ["GET", "/session"], ["GET", "/overview"], ["GET", `/businesses/${A.businessId}`],
      ["POST", `/businesses/${A.businessId}/payments`, { id: uuid(), amount: 1, paidUntil: Date.now() }], ["DELETE", `/businesses/${A.businessId}/payments/${uuid()}`], ["PATCH", `/businesses/${A.businessId}`, { suspended: true }],
      ["POST", "/businesses", { name: "X", vertical: "retail", owner: { name: "O", username: "own", pin: "1234" } }],
      ["POST", `/businesses/${A.businessId}/staff/${A.ids.cashier}/pin`, { pin: "9999" }],
    ];
    for (const [m, p, body] of calls) {
      err(await adm(m, p, body, ""), 401, "unauthorized");
      err(await api.call(m, `/admin${p}`, { body, token: A.owner }), 401, "unauthorized");                       // tenant bearer
      err(await adm(m, p, body, `delve_admin=${A.owner}`), 401, "unauthorized");                                   // tenant token in the admin cookie
      err(await adm(m, p, body, `delve_session=${A.owner}`), 401, "unauthorized");                                 // tenant cookie
      err(await adm(m, p, body, "delve_admin=" + "x".repeat(43)), 401, "unauthorized");
    }
    const token = cookie.split("=")[1];
    err(await api.get("/me", token), 401, "unauthorized");                                                         // admin token as tenant bearer
    err(await api.call("GET", "/me", { headers: { cookie: `delve_session=${token}` } }), 401, "unauthorized");
    ok(await api.get("/me", A.owner));                                                                             // nothing above suspended Alpha
  });

  it("cross-origin writes are rejected even with a valid cookie", async () => {
    err(await api.call("PATCH", `/admin/businesses/${A.businessId}`, { body: { suspended: true }, headers: { cookie, origin: "https://evil.example" } }), 403, "forbidden");
    for (const origin of ["https://evil.example", "null", "invalid"]) {
      err(await api.call("POST", "/admin/login", { body: { key: ADMIN_KEY }, headers: { origin } }), 403, "forbidden");
    }
  });

  it("logout ends the session", async () => {
    const s = await signIn();
    ok(await adm("GET", "/overview", undefined, s.cookie));
    const out = await adm("POST", "/logout", {}, s.cookie);
    ok(out); assert.match(out.headers.get("set-cookie")!, /^delve_admin=; .*Max-Age=0/);
    err(await adm("GET", "/overview", undefined, s.cookie), 401, "unauthorized");
  });
});

describe("admin overview and detail", () => {
  it("overview lists every business with its account and staff", async () => {
    const r = await adm("GET", "/overview");
    ok(r);
    const a = r.body.businesses.find((b: any) => b.id === A.businessId), b = r.body.businesses.find((x: any) => x.id === B.businessId);
    assert.deepEqual({ code: a.code, name: a.name, vertical: a.vertical, suspended: a.suspended, staff: a.staff }, { code: A.code, name: "Alpha Grill", vertical: "restaurant", suspended: false, staff: 6 });
    assert.equal(b.staff, 3);
    assert.equal(a.online, 3);            // boss, waiter and cashier made requests; manager, waiter2 and kitchen only logged in
    assert.equal(b.online, 2);
    assert.ok(Math.abs(a.lastActivityAt - Date.now()) < 120_000 && a.createdAt <= a.lastActivityAt + 60_000);
    assert.deepEqual(r.body.totals, { businesses: 2, suspended: 0, staff: 9, online: 5 });
    assert.deepEqual(r.body.businesses.map((x: any) => x.name), ["Alpha Grill", "Bravo Duka"]);
    assert.ok(Math.abs(r.body.serverTime - Date.now()) < 60_000);
  });

  it("business detail: account, staff presence and details", async () => {
    const r = await adm("GET", `/businesses/${A.businessId}`);
    ok(r);
    const d = r.body;
    assert.equal(d.business.code, A.code); assert.equal(d.business.vatRatePercent, 18);
    assert.ok(Array.isArray(d.business.paymentMethods) && d.business.paymentMethods.includes("cash"));
    assert.equal(d.staff.length, 6);
    const who = (u: string) => d.staff.find((s: any) => s.username === u);
    assert.equal(who("boss").online, true); assert.equal(who("boss").role, "owner"); assert.ok(who("boss").lastSeenAt > 0);
    assert.equal(who("kitchen").online, false); assert.equal(who("kitchen").lastSeenAt, undefined);
    assert.deepEqual(d.payments, []);
    err(await adm("GET", `/businesses/${uuid()}`), 404, "not_found");
    err(await adm("GET", "/businesses/not-a-uuid"), 400, "invalid");
  });

  it("sales stay with the business: no admin answer carries orders, totals or takings", async () => {
    const answers = await Promise.all(["/overview", `/businesses/${A.businessId}`, `/businesses/${A.businessId}/logs`].map((p) => adm("GET", p)));
    for (const r of answers) {
      ok(r);
      const keys: string[] = [];
      JSON.stringify(r.body, (k, v) => { keys.push(k); return v; });
      assert.deepEqual(keys.filter((k) => /gross|order|sales|takings|byMethod|byDay|revenue|total$/i.test(k)), []);
      assert.doesNotMatch(JSON.stringify(r.body), /order activity|11000|14000/);
    }
  });

  it("lastSeenAt and suspended never reach tenants", async () => {
    const snap = await api.get("/snapshot", A.owner);
    ok(snap);
    assert.ok(!JSON.stringify(snap.body).includes("lastSeenAt"));
    assert.ok(!("suspended" in snap.body.business));
    assert.ok(!JSON.stringify((await api.get("/me", A.owner)).body).includes("lastSeenAt"));
  });
});

describe("admin actions", () => {
  it("creates a business whose owner can sign in", async () => {
    const r = await adm("POST", "/businesses", { name: "Charlie Cafe", vertical: "restaurant", owner: { name: "Asha", username: "asha", pin: "2468" }, sampleData: true });
    ok(r, 201);
    assert.match(r.body.business.code, /^[A-HJ-NP-Z2-9]{6}$/);
    ok(await api.login(r.body.business.code, "asha", "2468"));
    err(await adm("POST", "/businesses", { name: "", vertical: "retail", owner: { name: "O", username: "own", pin: "1234" } }), 400, "invalid");
    assert.equal((await adm("GET", "/overview")).body.totals.businesses, 3);
  });

  it("suspend blocks login, existing sessions and SSE; reactivate restores them", async () => {
    const sse = await openSse(srv, "/events", B.owner);
    assert.equal(sse.status, 200);
    const s = await adm("PATCH", `/businesses/${B.businessId}`, { suspended: true });
    ok(s); assert.equal(s.body.suspended, true); assert.equal(s.body.id, B.businessId);
    err(await api.login(B.code, "boss", "123456"), 403, "suspended");
    err(await api.login(B.code, "boss", "000000"), 401, "unauthorized");        // wrong PIN learns nothing
    err(await api.get("/me", B.owner), 403, "suspended");
    err(await api.get("/snapshot", B.cashier), 403, "suspended");
    err(await api.post("/orders", B.cashier, { id: uuid(), type: "counter", items: [item(B, "Sukari 1kg")] }), 403, "suspended");
    assert.equal((await openSse(srv, "/events", B.owner)).status, 403);
    const o = await adm("GET", "/overview");
    assert.equal(o.body.totals.suspended, 1);
    assert.equal(o.body.businesses.find((b: any) => b.id === B.businessId).suspended, true);
    ok(await api.get("/me", A.owner));                                           // other tenants untouched
    const end = Date.now() + 25_000;                                             // open stream ends at its next 15 s heartbeat
    while (!sse.done && Date.now() < end) await new Promise((r) => setTimeout(r, 200));
    assert.equal(sse.done, true);
    err(await adm("PATCH", `/businesses/${B.businessId}`, { suspended: "yes" }), 400, "invalid");
    err(await adm("PATCH", `/businesses/${uuid()}`, { suspended: true }), 404, "not_found");
    ok(await adm("PATCH", `/businesses/${B.businessId}`, { suspended: false }));
    ok(await api.get("/me", B.owner));                                           // the old session works again
    ok(await api.login(B.code, "boss", "123456"));
    const again = await openSse(srv, "/events", B.owner);
    assert.equal(again.status, 200); again.close();
  });

  it("a recorded payment moves the date, is kept once, can switch the business on, and can be removed", async () => {
    const path = `/businesses/${B.businessId}`, day = 86_400_000, body = { id: uuid(), amount: 50_000, paidUntil: Date.now() + 30 * day, note: "QK77" };
    ok(await adm("PATCH", path, { expiresAt: Date.now() - 3 * day }));                                              // unpaid past the grace day
    err(await api.get("/me", B.owner), 403, "suspended");
    const paid = await adm("POST", `${path}/payments`, body);
    ok(paid, 201); assert.equal(paid.body.status, "active"); assert.equal(paid.body.expiresAt, body.paidUntil);
    ok(await api.get("/me", B.owner));
    ok(await adm("POST", `${path}/payments`, body), 201);                                                         // a retry
    err(await adm("POST", `${path}/payments`, { ...body, amount: 1 }), 409, "id_conflict");
    err(await adm("POST", `/businesses/${A.businessId}/payments`, body), 409, "id_conflict");
    for (const bad of [{ amount: 0 }, { amount: -5 }, { amount: 1.5 }, { paidUntil: null }]) err(await adm("POST", `${path}/payments`, { ...body, id: uuid(), ...bad }), 400, "invalid");
    assert.deepEqual((await adm("GET", path)).body.payments.map((p: any) => [p.id, p.amount, p.note]), [[body.id, 50_000, "QK77"]]);

    ok(await adm("PATCH", path, { suspended: true }));
    const kept = await adm("POST", `${path}/payments`, { ...body, id: uuid() });                                   // money alone does not undo a manual shut-down
    assert.equal(kept.body.status, "suspended");
    const back = await adm("POST", `${path}/payments`, { ...body, id: uuid(), resume: true });
    assert.equal(back.body.status, "active");
    ok(await api.get("/me", B.owner));

    err(await adm("DELETE", `/businesses/${A.businessId}/payments/${body.id}`), 404, "not_found");
    const gone = await adm("DELETE", `${path}/payments/${body.id}`);
    ok(gone); assert.equal(gone.body.expiresAt, body.paidUntil);
    assert.equal((await adm("GET", path)).body.payments.length, 2);
    err(await adm("POST", `${path}/payments`, body), 409, "id_conflict");                                         // a late retry cannot bring it back
    err(await adm("DELETE", `${path}/payments/${body.id}`), 404, "not_found");
    ok(await adm("PATCH", path, { expiresAt: null }));
  });

  it("PIN reset sets the PIN, revokes sessions and is scoped to the business", async () => {
    const path = `/businesses/${A.businessId}/staff/${A.ids.cashier}/pin`;
    err(await adm("POST", `/businesses/${B.businessId}/staff/${A.ids.cashier}/pin`, { pin: "135790" }), 404, "not_found");   // staff of another business
    err(await adm("POST", `/businesses/${A.businessId}/staff/${uuid()}/pin`, { pin: "135790" }), 404, "not_found");
    err(await adm("POST", path, { pin: "12" }), 400, "invalid");
    err(await adm("POST", path, { pin: "abcdef" }), 400, "invalid");
    ok(await api.get("/me", A.cashier));                                         // none of the above changed anything
    ok(await adm("POST", path, { pin: "135790" }));
    err(await api.get("/me", A.cashier), 401, "unauthorized");
    err(await api.login(A.code, "cashier", "654321"), 401, "unauthorized");
    ok(await api.login(A.code, "cashier", "135790"));
  });

  it("login is rate limited after 20 failures, even with the right key (existing sessions keep working)", async () => {
    let last = 0, n = 0;
    for (; n < 25 && last !== 429; n++) last = (await api.call("POST", "/admin/login", { body: { key: "wrong" } })).status;
    assert.equal(last, 429);
    assert.ok(n <= 21, `limited after ${n} attempts`);
    const r = await api.call("POST", "/admin/login", { body: { key: ADMIN_KEY } });
    err(r, 429, "rate_limited");
    assert.ok(Number(r.headers.get("retry-after")) > 0);
    ok(await adm("GET", "/overview"));
  });
});

describe("admin disabled", () => {
  let off: Server;
  before(async () => { off = await startServer("b", { ADMIN_KEY: "" }); }, { timeout: 300_000 });
  after(() => cleanup(off));
  it("every admin endpoint is 403 when ADMIN_KEY is unset", async () => {
    const x = client(off);
    err(await x.call("POST", "/admin/login", { body: { key: "" } }), 403, "forbidden");
    err(await x.call("POST", "/admin/login", { body: { key: "anything" } }), 403, "forbidden");
    err(await x.get("/admin/overview"), 403, "forbidden");
    ok(await x.get("/health"));
  });
});
