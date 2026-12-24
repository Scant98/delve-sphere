// Hardware store end to end: accounts, pictures, prices, invoices, manual and online payment, tracking.
import { after, before, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import sharp from "sharp";
import { ADMIN_KEY, cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";

let srv: Server, api: Api, admin: string, amina: string, juma: string;
// A stand-in for Pesapal that answers the way its API reference describes.
const gateway = { orders: new Map<string, { id: string; amount: number; currency: string }>(), code: 0, submits: 0, amount: null as number | null };
const pesapal = createServer((req, res) => {
  let raw = ""; req.on("data", (d) => raw += d); req.on("end", () => {
    const url = new URL(req.url!, "http://x"), send = (o: object) => res.setHeader("content-type", "application/json").end(JSON.stringify({ status: "200", error: null, ...o }));
    if (url.pathname.endsWith("RequestToken")) return send({ token: "t", expiryDate: new Date(Date.now() + 300_000).toISOString() });
    if (req.headers.authorization !== "Bearer t") return res.writeHead(401).end("{}");
    if (url.pathname.endsWith("RegisterIPN")) return send({ ipn_id: "ipn-1" });
    if (url.pathname.endsWith("SubmitOrderRequest")) { const o = JSON.parse(raw); gateway.submits++; gateway.orders.set(`T-${o.id}`, o); return send({ order_tracking_id: `T-${o.id}`, redirect_url: `https://pay.test/${o.id}` }); }
    const o = gateway.orders.get(url.searchParams.get("orderTrackingId")!)!;
    send({ status_code: gateway.code, amount: gateway.amount ?? o.amount, currency: o.currency, merchant_reference: o.id, confirmation_code: "OK1", payment_method: "MpesaTZ", description: "", payment_status_description: "x" });
  });
});
const ok = (r: Res, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const as = (cookie: string) => (method: string, path: string, body?: unknown) => api.call(method, path, { body, headers: { cookie } });
const cookieOf = (r: Res) => r.headers.get("set-cookie")!.split(";")[0];
const join = async (name: string, phone: string) => cookieOf(await api.post("/store/account", undefined, { name, phone, password: "correct horse" }));
const place = (cookie: string, items: { id: string; qty: number }[], expectedTotal: number | null, extra = {}) =>
  as(cookie)("POST", "/store/orders", { items, fulfilment: "pickup", name: "Amina", phone: "0746000001", city: "", address: "", expectedTotal, ...extra });

before(async () => {
  pesapal.listen(0, "127.0.0.1"); await once(pesapal, "listening");
  srv = await startServer("a", { TRUST_PROXY: "1", PUBLIC_SERVER_URL: "https://shop.example", PESAPAL_CONSUMER_KEY: "k", PESAPAL_CONSUMER_SECRET: "s", PESAPAL_BASE_URL: `http://127.0.0.1:${(pesapal.address() as AddressInfo).port}` });
  api = client(srv);
  admin = cookieOf(await api.post("/admin/login", undefined, { key: ADMIN_KEY }));
  [amina, juma] = await Promise.all([join("Amina", "0746 000 001"), join("Juma", "+255746000002")]);
}, { timeout: 300_000 });
after(async () => { pesapal.close(); await cleanup(srv); });

it("keeps the admin closed to customers and never shows supplier costs in the shop", async () => {
  for (const cookie of ["", amina]) for (const p of ["products", "orders", "customers", "settings", "banners"]) assert.equal((await as(cookie)("GET", `/admin/store/${p}`)).status, 401);
  assert.equal((await as(amina)("PATCH", "/admin/store/products/sg3428mp", { price: 1 })).status, 401);
  assert.ok(ok(await as(admin)("GET", "/admin/store/products")).products.find((p: { id: string }) => p.id === "sg3428mp").cost > 0);
  const cart = JSON.stringify(ok(await api.post("/store/cart", undefined, { items: [{ id: "sg3428mp", qty: 1 }] })));
  const page = await (await fetch(`${srv.base}/hardware/p/sg3428mp`)).text();
  for (const text of [cart, page]) assert.doesNotMatch(text, /supplierNote|"cost|\\"cost/);
});

it("stores uploaded pictures as clean WebP, first picture first, and refuses other files", async () => {
  const send = (path: string, body: Uint8Array | string, cookie = admin) => fetch(`${srv.base}/api/v1${path}`, { method: "POST", headers: { cookie }, body: body as BodyInit });
  const png = await sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#c33" } }).png().toBuffer();
  assert.equal((await send("/admin/store/products/sg3428mp/pictures", png, amina)).status, 401);
  assert.equal((await send("/admin/store/products/sg3428mp/pictures", "<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'><script/></svg>")).status, 422);
  assert.equal((await send("/admin/store/products/sg3428mp/pictures", "not a picture")).status, 422);
  const { product } = await (await send("/admin/store/products/sg3428mp/pictures?main=1", png)).json() as { product: { pictures: { id: string; url: string; width: number }[] } };
  assert.equal(product.pictures.length, 2); assert.equal(product.pictures[0].width, 1600);
  const img = await fetch(srv.base + product.pictures[0].url);
  assert.equal(img.headers.get("content-type"), "image/webp"); assert.equal((await sharp(Buffer.from(await img.arrayBuffer())).metadata()).format, "webp");
  assert.match(await (await fetch(`${srv.base}/hardware/p/sg3428mp`)).text(), new RegExp(product.pictures[0].id));
  const back = ok(await as(admin)("PATCH", `/admin/store/pictures/${product.pictures[1].id}`)).product;
  assert.equal(back.pictures[0].id, product.pictures[1].id);
  ok(await as(admin)("DELETE", `/admin/store/pictures/${product.pictures[0].id}`));
  assert.equal((await fetch(srv.base + product.pictures[0].url)).status, 404);
});

it("previews bulk prices before saving and leaves existing prices alone", async () => {
  ok(await as(admin)("PATCH", "/admin/store/products/sg3428", { price: 777_000 }));
  const body = { category: "switching", markupPercent: 25, addVat: true, overwrite: false };
  const plan = ok(await as(admin)("POST", "/admin/store/pricing", { ...body, preview: true }));
  const price = async (id: string) => ok(await as(admin)("GET", "/admin/store/products")).products.find((p: { id: string }) => p.id === id);
  const x = plan.examples[0];
  assert.equal((await price(x.id)).price, null);
  assert.equal(x.price, Math.ceil(x.cost * 1.25 * 1.18 / 500) * 500);
  ok(await as(admin)("POST", "/admin/store/pricing", { ...body, preview: false }));
  assert.equal((await price(x.id)).price, x.price); assert.equal((await price("sg3428")).price, 777_000);
});

it("quotes an unpriced order, then takes a manual payment in parts and tracks it to delivery", async () => {
  const items = [{ id: "huawei-ap371-213", qty: 2 }], me = as(amina), staff = as(admin);
  const o = ok(await place(amina, items, null, { fulfilment: "delivery", city: "Arusha", address: "Sokoine Road" }), 201).order, path = `/store/orders/${o.invoice}`, apath = `/admin/store/orders/${o.invoice}`;
  assert.match(o.invoice, /^DLV-\d{4}-\d{5}$/); assert.equal(o.status, "review"); assert.equal(o.total, null);
  assert.equal((await me("POST", `${path}/payments`, { method: "bank", reference: "ABC123" })).status, 409, "cannot pay before it is confirmed");
  assert.equal((await staff("PATCH", apath, { confirm: true })).status, 422, "needs prices");
  assert.equal(ok(await staff("PATCH", apath, { prices: [400_000], deliveryFee: 20_000, confirm: true })).order.total, 820_000);
  assert.equal((await staff("PATCH", apath, { status: "shipped" })).status, 409, "unpaid goods do not leave");
  // someone else's order looks like no order
  for (const [m, p] of [["GET", path], ["DELETE", path], ["PUT", `${path}/payments`]] as const) assert.equal((await as(juma)(m, p)).status, 404);
  const claim = ok(await me("POST", `${path}/payments`, { method: "bank", reference: "ABC123" }), 201).order;
  assert.equal(claim.status, "awaiting_payment"); assert.equal(claim.paid, 0, "a claim is not money");
  assert.equal((await me("POST", `${path}/payments`, { method: "bank", reference: "ABC124" })).status, 409);
  const part = ok(await staff("PATCH", `/admin/store/payments/${claim.payments[0].id}`, { accept: true, amount: 500_000 })).order;
  assert.equal(part.status, "awaiting_payment");
  assert.equal((await staff("PATCH", apath, { prices: [1] })).status, 409, "prices are locked once money arrived");
  assert.equal((await me("DELETE", path)).status, 409);
  assert.equal((await staff("POST", `${apath}/payments`, { method: "cash", amount: 320_001 })).status, 422);
  assert.equal(ok(await staff("POST", `${apath}/payments`, { method: "cash", amount: 320_000 }), 201).order.status, "paid");
  assert.equal((await staff("PATCH", apath, { status: "ready" })).status, 422, "pickup step on a delivery");
  for (const status of ["preparing", "shipped", "out_for_delivery", "delivered"]) ok(await staff("PATCH", apath, { status, courier: "Bus", courierRef: "T 123 ABC" }));
  const t = ok(await api.post("/store/track", undefined, { invoice: o.invoice.toLowerCase(), phone: "746000001" })).tracking;
  assert.equal(t.status, "delivered"); assert.equal(t.courierRef, "T 123 ABC");
  assert.doesNotMatch(JSON.stringify(t), /Sokoine|Amina|746000001|820000|ABC123/);
  assert.equal((await api.post("/store/track", undefined, { invoice: o.invoice, phone: "0746000009" })).status, 404);
});

it("renders every shop page, signed in and out", async () => {
  const invoice = ok(await as(amina)("GET", "/store/orders")).orders[0].invoice;
  const page = async (path: string, cookie = "") => { const r = await fetch(srv.base + path, { headers: { cookie }, redirect: "manual" }); return { status: r.status, html: (await r.text()).replaceAll("<!-- -->", ""), to: r.headers.get("location") }; };
  const want: [string, RegExp][] = [["", /what’s new/], ["/c/wifi", /Add to Cart/], ["/search?q=omada%20poe", /Results for/], ["/compare?ids=sg3428mp,sg3452p", /PoE budget/], ["/account", /Hello, Amina/], ["/checkout", /Checkout/], [`/orders/${invoice}`, /Sokoine Road/], ["/track", /Invoice number/]];
  for (const [path, text] of want) {
    const r = await page(`/hardware${path}`, amina);
    assert.equal(r.status, 200, path); assert.match(r.html, text, path); assert.doesNotMatch(r.html, /Only plain objects|__next_error__/, path);
  }
  assert.match((await page("/hardware/account")).html, /Sign in/);
  for (const path of ["/hardware/checkout", `/hardware/orders/${invoice}`]) assert.match((await page(path)).to ?? "", /^\/hardware\/account\?next=/);
  for (const path of ["/hardware/c/nope", "/hardware/p/nope"]) assert.equal((await page(path)).status, 404);
  assert.doesNotMatch((await page(`/hardware/orders/${invoice}`, juma)).html, /Sokoine/);
});

it("never sells the last unit twice, checks the total, and restocks a cancelled order", async () => {
  const staff = as(admin), stock = async () => ok(await staff("GET", "/admin/store/products")).products.find((p: { id: string }) => p.id === "sg3452p").stock;
  ok(await staff("PATCH", "/admin/store/products/sg3452p", { price: 1_000_000, stock: 1 }));
  const items = [{ id: "sg3452p", qty: 1 }];
  assert.equal((await place(amina, items, 900_000)).body.error, "price_changed");
  assert.equal((await place(amina, items, null)).body.error, "price_changed");
  const both = await Promise.all([place(amina, items, 1_000_000), place(juma, items, 1_000_000)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]); assert.equal(await stock(), 0);
  const win = both[0].status === 201 ? amina : juma, o = both.find((r) => r.status === 201)!.body.order;
  assert.equal(o.status, "awaiting_payment");
  assert.equal(ok(await as(win)("DELETE", `/store/orders/${o.invoice}`)).order.status, "cancelled"); assert.equal(await stock(), 1);
  assert.equal((await as(win)("DELETE", `/store/orders/${o.invoice}`)).status, 409); assert.equal(await stock(), 1);
});

it("takes an online payment only on Pesapal's word, once, and undoes a reversal", async () => {
  ok(await as(admin)("PATCH", "/admin/store/products/sg3428", { stock: 50 }));
  const me = as(amina), o = ok(await place(amina, [{ id: "sg3428", qty: 1 }], 777_000), 201).order, path = `/store/orders/${o.invoice}`;
  const urls = await Promise.all([me("PUT", `${path}/payments`), me("PUT", `${path}/payments`)]);
  assert.equal(ok(urls[0]).url, ok(urls[1]).url); assert.equal(gateway.orders.size, 1);
  const [tracking, sent] = [...gateway.orders][0]; assert.equal(sent.amount, 777_000); assert.equal(sent.currency, "TZS");
  const notify = async () => ok(await api.get(`/store/pesapal?OrderTrackingId=${tracking}&OrderMerchantReference=${sent.id}&OrderNotificationType=IPNCHANGE`)).status;
  gateway.code = 0; assert.equal(await notify(), 200); assert.equal(ok(await me("GET", path)).order.status, "awaiting_payment", "a notification alone proves nothing");
  gateway.code = 2; await notify(); assert.equal(ok(await me("GET", path)).order.payments[0].status, "failed");
  gateway.code = 1; await Promise.all([notify(), notify(), notify()]);
  const paid = ok(await me("GET", path)).order;
  assert.equal(paid.status, "paid"); assert.equal(paid.paid, 777_000); assert.equal(paid.events.filter((e: { status: string }) => e.status === "paid").length, 1);
  assert.equal((await me("PUT", `${path}/payments`)).status, 409);
  gateway.code = 3; await notify(); const undone = ok(await me("GET", path)).order; assert.equal(undone.status, "awaiting_payment"); assert.equal(undone.paid, 0);
  assert.equal(ok(await api.get("/store/pesapal?OrderTrackingId=unknown")).status, 500);
  // paying less than the invoice does not release the goods
  gateway.code = 0; ok(await me("PUT", `${path}/payments`)); gateway.code = 1; gateway.amount = 1000;
  const less = ok(await me("GET", path)).order; assert.equal(less.status, "awaiting_payment"); assert.equal(less.paid, 1000); gateway.amount = null;
});

it("protects accounts: duplicates, guessing, cross-site writes, password links", async () => {
  assert.equal((await api.post("/store/account", undefined, { name: "Copy", phone: "746000001", password: "12345678" })).status, 409);
  const login = (login: string, password: string) => api.post("/store/account/session", undefined, { login, password });
  ok(await login("+255 746 000 002", "correct horse"));
  assert.equal((await api.call("POST", "/store/orders", { body: {}, headers: { cookie: amina, origin: "https://evil.example" } })).status, 403);
  for (let i = 0; i < 6; i++) assert.equal((await login("0746000001", "wrong password")).status, 403);
  assert.equal((await login("0746000001", "correct horse")).status, 429);
  const c = ok(await as(admin)("GET", "/admin/store/customers")).customers.find((x: { name: string }) => x.name === "Juma");
  const token = ok(await as(admin)("POST", `/admin/store/customers/${c.id}/reset`)).path.split("token=")[1];
  const reset = () => api.call("PUT", "/store/account/password", { body: { token, password: "a new password" } });
  const fresh = cookieOf(await reset()); assert.equal((await reset()).status, 403, "one use only");
  assert.equal(ok(await as(juma)("GET", "/store/account")).customer, null, "old sessions end"); assert.equal(ok(await as(fresh)("GET", "/store/account")).customer.name, "Juma");
});
