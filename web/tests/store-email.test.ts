// Shop emails: who gets what, retries, password links, and nothing sent while email is off.
import { after, before, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { ADMIN_KEY, cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";

interface Mail { from: string; to: string[]; subject: string; text: string; html: string }
let srv: Server, api: Api, admin: string, amina: string;
// A stand-in for Resend, following its API reference.
const box: Mail[] = [], keys: string[] = [], headers: Record<string, unknown>[] = [];
let answer = 200;
const resend = createServer((req, res) => {
  let raw = ""; req.on("data", (d) => raw += d); req.on("end", () => {
    keys.push(String(req.headers["idempotency-key"])); headers.push(req.headers);
    const mail = JSON.parse(raw) as Mail, code = mail.to[0] === "refused@example.com" ? 422 : answer;
    if (code === 200) box.push(mail);
    res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(code === 200 ? { id: "x" } : { statusCode: code, name: "error", message: "Not today" }));
  });
});
const ok = (r: Res, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const as = (cookie: string) => (method: string, path: string, body?: unknown) => api.call(method, path, { body, headers: { cookie } });
const cookieOf = (r: Res) => r.headers.get("set-cookie")!.split(";")[0];
const join = async (name: string, phone: string, email = "") => cookieOf(await api.post("/store/account", undefined, { name, phone, email, password: "correct horse" }));
const order = (cookie: string, extra = {}, expectedTotal: number | null = 777_000) =>
  as(cookie)("POST", "/store/orders", { items: [{ id: "sg3428", qty: 1 }], fulfilment: "pickup", name: "Amina <b>", phone: "0746000001", city: "", address: "", expectedTotal, ...extra });
async function mail(to: string, subject: RegExp, ms = 9000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) { const m = box.find((x) => x.to[0] === to && subject.test(x.subject)); if (m) return m; }
  assert.fail(`no email to ${to} matching ${subject}; got ${box.map((m) => `${m.to}: ${m.subject}`).join(" | ")}`);
}
const settings = async () => ok(await as(admin)("GET", "/admin/store/settings"));

before(async () => {
  resend.listen(0, "127.0.0.1"); await once(resend, "listening");
  srv = await startServer("a", { TRUST_PROXY: "1", PUBLIC_SERVER_URL: "https://shop.example", RESEND_API_KEY: "re_secret", EMAIL_FROM: "DELVE <orders@shop.example>", RESEND_BASE_URL: `http://127.0.0.1:${(resend.address() as AddressInfo).port}` });
  api = client(srv);
  admin = cookieOf(await api.post("/admin/login", undefined, { key: ADMIN_KEY }));
  const s = (await settings()).settings;
  ok(await as(admin)("PUT", "/admin/store/settings", { ...s, alertEmail: "staff@example.com", pickupAddress: "Kariakoo shop" }));
  ok(await as(admin)("PATCH", "/admin/store/products/sg3428", { price: 777_000, stock: 50 }));
  amina = await join("Amina", "0746000001", "Amina@Example.com");
}, { timeout: 300_000 });
after(async () => { resend.close(); await cleanup(srv); });

it("emails the customer and staff at each step, once, with escaped text and working links", async () => {
  const { invoice } = ok(await order(amina), 201).order, path = `/store/orders/${invoice}`, apath = `/admin/store/orders/${invoice}`;
  const first = await mail("amina@example.com", new RegExp(`${invoice} received`));
  assert.equal(first.from, "DELVE <orders@shop.example>"); assert.match(first.text, /TZS 777,000/); assert.ok(first.text.includes(`https://shop.example/hardware/orders/${invoice}`));
  assert.doesNotMatch(first.html, /Amina <b>/); assert.match(first.html, /Amina &#60;b&#62;/);
  await mail("staff@example.com", /^New order/);
  ok(await as(amina)("POST", `${path}/payments`, { method: "bank", reference: "ABC123" }), 201);
  assert.match((await mail("staff@example.com", /^Check a payment/)).text, /ABC123/);
  const claim = ok(await as(admin)("GET", apath)).order.payments[0].id;
  ok(await as(admin)("PATCH", `/admin/store/payments/${claim}`, { accept: true }));
  await mail("amina@example.com", /^Payment received/);
  ok(await as(admin)("PATCH", apath, { status: "preparing" }));
  ok(await as(admin)("PATCH", apath, { status: "ready", eta: "Friday" }));
  const ready = await mail("amina@example.com", /ready to collect/); assert.match(ready.text, /Kariakoo shop/); assert.match(ready.text, /Friday/);
  ok(await as(admin)("PATCH", apath, { status: "delivered" })); await mail("amina@example.com", /is collected/);
  assert.equal(box.filter((m) => m.to[0] === "amina@example.com").length, 4, "nothing extra, nothing twice"); assert.equal(new Set(keys).size, keys.length);
  assert.match(String(headers[0].authorization), /^Bearer re_secret$/); assert.ok(headers[0]["user-agent"]);
});

it("uses the address given at checkout, and sends nothing when it is cleared", async () => {
  ok(await order(amina, { email: "Shop@Example.com" }), 201); await mail("shop@example.com", /received/);
  const n = box.filter((m) => m.to[0] === "amina@example.com").length, { invoice } = ok(await order(amina, { email: "" }), 201).order;
  await mail("staff@example.com", new RegExp(`New order ${invoice}`)); assert.equal(box.filter((m) => m.to[0] === "amina@example.com").length, n);
  assert.equal((await order(amina, { email: "not an address" })).status, 400);
});

it("keeps the order when email is down, retries with the same key, and gives up on a refused address", async () => {
  answer = 500; const from = keys.length;
  const { invoice } = ok(await order(amina), 201).order;
  while (keys.length < from + 2) await new Promise((r) => setTimeout(r, 100));
  assert.match((await settings()).email.lastError, /500 Not today/);
  answer = 200; await mail("amina@example.com", new RegExp(`${invoice} received`), 15_000);
  const sent = keys.slice(from); assert.equal(new Set(sent).size, 2); assert.equal(sent.length, 4, "each message: one failure, one success");
  ok(await order(amina, { email: "refused@example.com" }), 201);
  for (const end = Date.now() + 9000; (await settings()).email.failed !== 1;) { assert.ok(Date.now() < end); await new Promise((r) => setTimeout(r, 200)); }
});

it("sends a one-time password link and never reveals who has an account", async () => {
  await join("Juma", "0746000002");   // no email
  const ask = (login: string) => api.post("/store/account/reset", undefined, { login });
  const before = box.length;
  assert.deepEqual([ok(await ask("nobody@example.com")), ok(await ask("0746000002"))], [ok(await ask("0746 000 001")), { ok: true }]);
  const m = await mail("amina@example.com", /new password/), token = /token=([\w-]+)/.exec(m.text)![1];
  assert.equal(box.length, before + 1);
  const set = () => api.call("PUT", "/store/account/password", { body: { token, password: "a new password" } });
  ok(await set()); assert.equal((await set()).status, 403);
  assert.equal(ok(await as(amina)("GET", "/store/account")).customer, null, "old sessions end");
  ok(await ask("0746000001")); ok(await ask("0746000001")); assert.equal((await ask("0746000001")).status, 429);
});

it("tests email from the admin only, and hides the alert address and key from the shop", async () => {
  assert.equal((await api.post("/admin/store/email", undefined, { to: "x@example.com" })).status, 401);
  ok(await as(admin)("POST", "/admin/store/email", { to: "x@example.com" })); await mail("x@example.com", /Test email/);
  const bad = await as(admin)("POST", "/admin/store/email", { to: "refused@example.com" }); assert.equal(bad.status, 502); assert.match(bad.body.message, /Not today/);
  assert.doesNotMatch(JSON.stringify(await settings()), /re_secret/);
  const juma = cookieOf(await api.post("/store/account/session", undefined, { login: "0746000002", password: "correct horse" }));
  const { invoice } = ok(await order(juma), 201).order;
  const page = async (p: string, cookie = juma) => (await fetch(srv.base + p, { headers: { cookie } })).text();
  const view = await page(`/hardware/orders/${invoice}`); assert.ok(view.includes(invoice)); assert.doesNotMatch(view, /staff@example\.com/);
  assert.match(await page("/hardware/checkout"), /Email for order updates|Loading|cart is empty/);
  assert.match(await page("/hardware/account", ""), /Forgot your password/);
});

it("still takes orders with email switched off, and sends no old news", async () => {
  const off = await startServer("b", { TRUST_PROXY: "1", RESEND_BASE_URL: "http://127.0.0.1:1", RESEND_API_KEY: "", EMAIL_FROM: "" });
  try {
    const a = client(off), c = cookieOf(await a.post("/store/account", undefined, { name: "Amina", phone: "0746000001", email: "amina@example.com", password: "correct horse" }));
    ok(await a.call("POST", "/store/orders", { body: { items: [{ id: "sg3428", qty: 1 }], fulfilment: "pickup", name: "Amina", phone: "0746000001", city: "", address: "", expectedTotal: null }, headers: { cookie: c } }), 201);
    assert.equal((await a.post("/store/account/reset", undefined, { login: "0746000001" })).status, 422);
    const staff = cookieOf(await a.post("/admin/login", undefined, { key: ADMIN_KEY }));
    const { email } = ok(await a.call("GET", "/admin/store/settings", { headers: { cookie: staff } }));
    assert.deepEqual([email.waiting, email.sent, email.failed], [0, 0, 0]); assert.ok(email.missing.includes("RESEND_API_KEY"));
  } finally { await cleanup(off); }
});
