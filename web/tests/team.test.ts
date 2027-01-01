// The boxes of the sign-in page: who is on them, who may know, and what a device keeps.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";
import { tenant, type Tenant } from "./fixtures.ts";
import { forgetCrew, initials, keepCrew, keptCrew } from "../src/lib/crew.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant;
const ok = (r: Res) => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const names = (team: { username: string }[]) => team.map((m) => m.username).sort();

before(async () => { srv = await startServer("a"); api = client(srv); A = await tenant(api, "restaurant", "Alpha Grill"); B = await tenant(api, "retail", "Bravo Duka"); }, { timeout: 300_000 });
after(() => cleanup(srv));

describe("the team on the sign-in page", () => {
  it("is the floor staff of this business, for anyone who signed in", async () => {
    for (const t of [A.waiter, A.cashier, A.owner]) {
      const { team, staff } = ok(await api.get("/snapshot", t));
      assert.deepEqual(names(team), ["cashier", "kitchen", "waiter", "waiter2"]);
      for (const m of team) assert.deepEqual(Object.keys(m).sort(), ["name", "role", "username"]);
      assert.equal(staff.length, t === A.owner ? 6 : 1);   // the staff list itself stays with the managers
    }
    assert.deepEqual(names(ok(await api.get("/snapshot", B.cashier)).team), ["cashier"]);
  });
  it("comes with the sign-in, also for the clock", async () => {
    assert.deepEqual(names(ok(await api.login(A.code, "waiter", "654321")).team), ["cashier", "kitchen", "waiter", "waiter2"]);
    const clock = ok(await api.call("POST", "/auth/login", { body: { businessCode: A.code, username: "waiter", pin: "654321", clockOnly: true } }));
    assert.equal(clock.team.length, 4);
    assert.equal((await api.get("/snapshot", clock.token)).status, 403);
  });
  it("is never told for a code alone", async () => {
    for (const r of [await api.login(A.code, "waiter", "000000"), await api.login(A.code, "ghost", "654321"), await api.get("/snapshot")]) {
      assert.equal(r.status, 401); assert.equal(r.body.team, undefined); assert.doesNotMatch(JSON.stringify(r.body), /waiter2|kitchen/);
    }
  });
  it("loses a person whose login was switched off", async () => {
    const r = await api.put(`/staff/${A.ids.waiter2}`, A.owner, { name: "waiter2", username: "waiter2", role: "waiter", active: false });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(names(ok(await api.get("/snapshot", A.waiter)).team), ["cashier", "kitchen", "waiter"]);
  });
});

describe("what the device keeps", () => {
  const m = new Map<string, string>(), s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
  const biz = { code: "ABC", name: "Alpha" }, who = (name: string, role: "waiter" | "cashier" | "kitchen") => ({ name, username: name.toLowerCase(), role });
  it("puts waiters first, and only name, username and role", () => {
    keepCrew(biz, [who("Zed", "kitchen"), who("Cash", "cashier"), { ...who("Neema", "waiter"), id: "x" } as never, who("Asha", "waiter")], s);
    assert.deepEqual(keptCrew(s)?.team.map((x) => x.name), ["Asha", "Neema", "Cash", "Zed"]);
    assert.doesNotMatch(m.get("delve_team")!, /"id"/);
  });
  it("keeps the list when an older server sends none, and follows another business", () => {
    keepCrew(biz, undefined, s); assert.equal(keptCrew(s)?.code, "ABC");
    keepCrew({ code: "XYZ", name: "Other" }, [who("Ali", "cashier")], s); assert.deepEqual(keptCrew(s), { code: "XYZ", business: "Other", team: [who("Ali", "cashier")] });
    forgetCrew(s); assert.equal(keptCrew(s), null);
    m.set("delve_team", "{broken"); assert.equal(keptCrew(s), null);
    assert.equal(keptCrew(), null); keepCrew(biz, [who("Ali", "cashier")]); forgetCrew();   // no storage at all: the username is typed, nothing breaks
  });
  it("makes initials", () => assert.deepEqual(["Neema", "Neema Joseph", "Ally Juma Said", " "].map(initials), ["N", "NJ", "AS", ""]));
});
