import { before, after, it } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ADMIN_KEY, startServer, cleanup, client, openSse, type Server, type Api, type Res } from "./harness.ts";
import { tenant, type Tenant } from "./fixtures.ts";
import { lifecycle, GRACE_MS } from "../src/server/platform.ts";

let srv: Server, api: Api, a: Tenant, b: Tenant, cookie: string;
const hits: { path: string; businessId: string }[] = [];
const receiver = createServer((req,res) => {
  let raw = "";
  req.on("data", c => raw += c);
  req.on("end", () => { hits.push({path: req.url!, businessId: JSON.parse(raw).businessId}); res.end("ok"); });
});
function check(r: Res, status = 200) {
  assert.equal(r.status, status, r.body?.error);
  return r.body;
}
const admin = (method: string, path: string, body?: object) => api.call(method, "/admin/businesses" + path, { headers: {cookie}, body });
const url = (t: Tenant) => "/" + t.businessId;
before(async () => {
  await new Promise<void>(resolve => receiver.listen(0,"127.0.0.1", resolve));
  srv = await startServer("a", { ALLOW_PRIVATE_WEBHOOKS: "1", ALLOW_INSECURE_WEBHOOKS: "1", PUBLIC_SERVER_URL: "https://test.example.org" });
  api = client(srv);
  cookie = (await api.post("/admin/login", undefined, { key: ADMIN_KEY })).headers.get("set-cookie")!.split(";")[0];
  [a,b] = await Promise.all([tenant(api, "restaurant","Alpha"), tenant(api, "retail","Bravo")]);
}, { timeout: 300000 });
after(async () => { receiver.close(); await cleanup(srv); });

it("keeps platform routes company-only and stores customer data in physically separate files", async () => {
  for (const t of [a,b]) {
    const db = new DatabaseSync(join(srv.dataDir,"customers",t.businessId+".db"), { readOnly:true });
    for (const table of ["staff","products","sessions"])
      assert.deepEqual(db.prepare("SELECT DISTINCT businessId FROM "+table).all().map(r=>r.businessId),[t.businessId]);
    db.close();
    check(await api.get("/admin/businesses"+url(t)+"/logs", t.owner),401);
    check(await api.patch("/admin/businesses"+url(t)+"/settings",t.owner,{name:"Other"}),401);
    check(await api.post("/admin/businesses"+url(t)+"/handoff",t.owner,{}),401);
  }
  const db = new DatabaseSync(join(srv.dataDir,"platform.db"), {readOnly:true});
  assert.throws(() => db.prepare("SELECT * FROM orders"));
  assert.throws(() => db.prepare("SELECT * FROM staff"));
  db.close();
  const list = await Promise.all(Array.from({length:20},(_,i)=>api.get("/me",i%2?a.owner:b.owner,{"x-business-id":i%2?b.businessId:a.businessId})));
  list.forEach((r,i)=>assert.equal(check(r).business.id, i%2?a.businessId:b.businessId));
});

it("one-time activation can be replaced, cannot cross tenants, and never returns an owner session or key in logs", async () => {
  const r = await admin("POST","",{name:"Demo",mode:"demo",vertical:"retail",owner:{name:"Private Name",username:"demoowner"},sampleData:true});
  const { business, handoff, token } = check(r,201);
  const path = "/"+business.id;
  assert.equal(token,undefined);
  assert.equal(r.headers.get("cache-control"),"no-store");
  assert.equal(handoff.appUrl,"https://test.example.org/activate");
  assert.equal(handoff.serverUrl,"https://test.example.org");
  assert.equal(handoff.businessCode,business.code);
  const fresh = check(await admin("POST",path+"/handoff"));
  assert.notEqual(fresh.credential,handoff.credential);
  // Looking a key up says whose it is and leaves it usable; every wrong detail gets the same answer.
  const look = (credential:string, more = {}) => api.post("/auth/activate/check",undefined,{username:"demoowner",businessCode:business.code,credential,...more});
  const activate = (credential:string, businessCode = business.code) => api.post("/auth/activate",undefined,{username:"demoowner",businessCode,credential,pin:"451261"});
  check(await activate(handoff.credential),403);
  check(await activate(fresh.credential,b.code),403);
  check(await admin("PATCH",path,{suspended:true}));
  assert.equal(check(await activate(fresh.credential),403)&&(await activate(fresh.credential)).body.error,"suspended");
  assert.equal((await activate(handoff.credential)).body.error,"forbidden");
  check(await admin("PATCH",path,{suspended:false}));
  for (let i=0;i<2;i++) { const seen = check(await look(fresh.credential)); assert.deepEqual([seen.owner,seen.name,seen.vertical],["Private Name","Demo","retail"]); assert.ok(!JSON.stringify(seen).includes(business.id)); }
  const no = await Promise.all([look(handoff.credential),look("x"),look(fresh.credential,{username:"someone"}),look(fresh.credential,{businessCode:b.code}),look(fresh.credential,{businessCode:"NOCODE"})]);
  no.forEach(x=>assert.deepEqual(check(x,403),no[0].body));
  const replies = await Promise.all([activate(fresh.credential),activate(fresh.credential)]);
  assert.deepEqual(replies.map(r=>r.status).sort(),[200,403]);
  check(await admin("POST",path+"/handoff"),404);
  check(await api.login(business.code,"demoowner","451261"));
  const detail = check(await admin("GET",path));
  assert.equal(detail.activationPending,false);
  assert.ok(!JSON.stringify(detail).includes(fresh.credential));
  const logs = JSON.stringify(check(await admin("GET",path+"/logs")));
  assert.doesNotMatch(logs,/Private Name|demoowner|451261|digest|token|pinHash/);
  assert.ok(!logs.includes(handoff.credential) && !logs.includes(fresh.credential));
  assert.equal((await look(fresh.credential)).status,403);
  assert.match(logs,/activated/);
});

it("enforces expiry, grace and manual suspension on sessions, streams and independent delivery queues", async () => {
  const receiverAddress = receiver.address();
  assert.ok(receiverAddress && typeof receiverAddress !== "string");
  for (const t of [a,b]) check(await api.post("/webhooks", t.owner, {url:"http://127.0.0.1:"+receiverAddress.port+url(t)}),201);
  const now = Date.now();
  const scheduled = check(await admin("PATCH",url(a),{expiresAt:now-1000}));
  assert.equal(scheduled.status,"grace");
  assert.equal(scheduled.graceUntil,now-1000+GRACE_MS);
  assert.equal(lifecycle({...scheduled,suspended:0},scheduled.graceUntil).status,"expired");
  check(await api.get("/me",a.owner));
  const streamA = await openSse(srv,"/events",a.owner), streamB = await openSse(srv,"/events",b.owner);
  try {
    assert.equal(check(await admin("PATCH",url(a),{expiresAt:now-GRACE_MS-100})).status,"expired");
    check(await api.get("/snapshot",a.owner),403);
    check(await api.login(a.code,"boss","123456"),403);
    check(await admin("PATCH",url(a)+"/settings",{name:"Paused",vatRatePercent:15,paymentMethods:["cash"]}));
    check(await admin("PATCH",url(b)+"/settings",{name:"Open"}));
    await streamB.waitFor(e=>e.data.data?.name==="Open");
    for (let i=0;i<60 && (!streamA.done || !hits.length);i++) await sleep(100);
    assert.ok(streamA.done);
    assert.deepEqual(hits,[{path:url(b),businessId:b.businessId}]);
    assert.equal(check(await admin("GET",url(a)+"/logs")).deliveries.pending,true);
    check(await admin("PATCH",url(a),{suspended:true,expiresAt:null}));
    check(await api.get("/me",a.owner),403);
    check(await admin("PATCH",url(a),{suspended:false}));
    assert.equal(check(await api.get("/me",a.owner)).business.name,"Paused");
    for (let i=0;i<60 && hits.length<2;i++) await sleep(100);
    assert.deepEqual(hits[1],{path:url(a),businessId:a.businessId});
    assert.deepEqual(streamA.events, []);
    assert.deepEqual(streamB.events.map(e => [e.data.entity, e.data.id, e.data.data.name]),
      [["business", b.businessId, "Open"]]);
    assert.equal(check(await api.get("/me",b.owner)).business.name,"Open");
    const logs = JSON.stringify(check(await admin("GET",url(a)+"/logs")));
    assert.doesNotMatch(logs,/Paused|Open|127\.0\.0\.1|waiter|cashier|secret|username|staffId/);
  } finally { streamA.close(); streamB.close(); }
});
