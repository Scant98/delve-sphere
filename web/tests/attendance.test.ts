/* eslint-disable @typescript-eslint/no-explicit-any */
// HR attendance over HTTP (SPEC §12): linking people to till logins, clocking, the manager's view and corrections, roles, tenancy.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";
import { tenant, uuid, type Tenant } from "./fixtures.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant, accountant: string;
const ok = (r: Res, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const err = (r: Res, status: number, code: string) => { assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.error, code, JSON.stringify(r.body)); };
const H = 3600_000;
const eat = (ms: number) => new Date(ms + 3 * H).toISOString().slice(0, 10);
const person = (name: string, over: object = {}) => ({ name, salary: 500_000, paye: true, nssf: true, startedOn: "2026-01-01", ...over });
const E = { asha: uuid(), juma: uuid(), other: uuid() };

before(async () => {
  srv = await startServer("a", { TRUST_PROXY: "1" });
  api = client(srv);
  A = await tenant(api, "restaurant", "Alpha Grill");
  B = await tenant(api, "retail", "Bravo Duka");
  for (const t of [A, B]) ok(await api.post("/books/setup", t.owner, { from: "2026-01-01", balances: [] }));
  const acc = uuid();
  ok(await api.put(`/staff/${acc}`, A.owner, { name: "Acc", username: "acc", role: "accountant", pin: "654321" }), 201);
  accountant = ok(await api.login(A.code, "acc", "654321")).token;
}, { timeout: 300_000 });
after(() => cleanup(srv));

describe("linking people to till logins", () => {
  it("links, refuses a second link, another business's login, and unlinks", async () => {
    const v = ok(await api.put(`/books/people/${E.asha}`, A.owner, person("Asha", { staffId: A.ids.waiter })), 201);
    assert.equal(v.staffId, A.ids.waiter);
    err(await api.put(`/books/people/${E.juma}`, A.owner, person("Juma", { staffId: A.ids.waiter })), 409, "staff_linked");
    err(await api.put(`/books/people/${E.juma}`, A.owner, person("Juma", { staffId: B.ids.manager })), 422, "invalid");
    err(await api.put(`/books/people/${E.other}`, B.owner, person("Other", { staffId: A.ids.cashier })), 422, "invalid");
    err(await api.put(`/books/people/${E.juma}`, A.owner, person("Juma", { staffId: "nope" })), 400, "invalid");
    ok(await api.put(`/books/people/${E.juma}`, A.owner, person("Juma", { staffId: null })), 201);
    ok(await api.put(`/books/people/${E.other}`, B.owner, person("Other")), 201);
    // left out keeps the link; null removes it; the same login may be re-linked to its own person
    assert.equal(ok(await api.put(`/books/people/${E.asha}`, A.owner, person("Asha", { job: "Waiter" }))).staffId, A.ids.waiter);
    assert.equal(ok(await api.put(`/books/people/${E.asha}`, A.owner, person("Asha", { staffId: null }))).staffId, undefined);
    assert.equal(ok(await api.put(`/books/people/${E.asha}`, A.owner, person("Asha", { job: "Waiter", staffId: A.ids.waiter }))).staffId, A.ids.waiter);
    const p = ok(await api.get("/books/people", A.manager));
    assert.equal(p.employees.find((e: any) => e.id === E.asha).staffId, A.ids.waiter);
    assert.equal(p.employees.find((e: any) => e.id === E.juma).staffId, undefined);
  });
});

describe("clocking", () => {
  it("clocks the caller in and out, idempotent on id", async () => {
    err(await api.post("/attendance/clock", undefined, { id: uuid(), action: "in" }), 401, "unauthorized");
    assert.deepEqual(ok(await api.get("/attendance/me", A.cashier)), { linked: false, today: [] });
    err(await api.post("/attendance/clock", A.cashier, { id: uuid(), action: "in" }), 409, "not_linked");
    err(await api.post("/attendance/clock", A.waiter, { id: uuid(), action: "out" }), 409, "not_in");
    err(await api.post("/attendance/clock", A.waiter, { id: uuid(), action: "sideways" }), 400, "invalid");
    const me0 = ok(await api.get("/attendance/me", A.waiter));
    assert.equal(me0.linked, true); assert.equal(me0.name, "Asha"); assert.equal(me0.open, undefined);
    const id = uuid(), t0 = Date.now();
    const r = ok(await api.post("/attendance/clock", A.waiter, { id, action: "in" }), 201);
    assert.equal(r.record.id, id); assert.equal(r.record.employeeId, E.asha); assert.equal(r.record.source, "clock"); assert.equal(r.record.outAt, undefined);
    assert.ok(r.record.inAt >= t0 && r.record.inAt <= Date.now()); assert.equal(r.record.date, eat(r.record.inAt)); assert.equal(r.open.id, id);
    const again = ok(await api.post("/attendance/clock", A.waiter, { id, action: "in" }), 200);
    assert.deepEqual(again.record, r.record);
    err(await api.post("/attendance/clock", A.waiter, { id: uuid(), action: "in" }), 409, "already_in");
    err(await api.post("/attendance/clock", B.owner, { id, action: "in" }), 409, "not_linked");
    const me1 = ok(await api.get("/attendance/me", A.waiter));
    assert.equal(me1.open.id, id); assert.equal(me1.today.length, 1);
    const out = ok(await api.post("/attendance/clock", A.waiter, { id: uuid(), action: "out" }));
    assert.equal(out.open, undefined); assert.equal(out.record.id, id); assert.ok(out.record.outAt > out.record.inAt);
    err(await api.post("/attendance/clock", A.waiter, { id: uuid(), action: "out" }), 409, "not_in");
    // the clock-in id is now closed: replaying it returns it, not a new shift
    assert.equal(ok(await api.post("/attendance/clock", A.waiter, { id, action: "in" })).record.outAt, out.record.outAt);
    const me2 = ok(await api.get("/attendance/me", A.waiter));
    assert.equal(me2.open, undefined); assert.equal(me2.today[0].outAt, out.record.outAt);
  });
});

describe("the manager's view and corrections", () => {
  const now = Date.now();
  const rec = (over: object = {}) => ({ employeeId: E.juma, inAt: now - 10 * H, outAt: now - 2 * H, ...over });
  const r1 = uuid(), r2 = uuid();

  it("validates manual records", async () => {
    err(await api.put(`/attendance/${uuid()}`, A.manager, rec({ outAt: now - 10 * H })), 422, "invalid");
    err(await api.put(`/attendance/${uuid()}`, A.manager, rec({ inAt: now - 30 * H, outAt: now - 5 * H })), 422, "invalid");
    err(await api.put(`/attendance/${uuid()}`, A.manager, rec({ inAt: now + H, outAt: null })), 422, "invalid");
    err(await api.put(`/attendance/${uuid()}`, A.manager, rec({ employeeId: E.other })), 422, "invalid");
    err(await api.put(`/attendance/${uuid()}`, A.manager, rec({ inAt: "x" })), 400, "invalid");
    err(await api.put("/attendance/not-a-uuid", A.manager, rec()), 400, "invalid");
    const a = ok(await api.put(`/attendance/${r1}`, A.manager, rec({ note: "forgot phone" })), 201);
    assert.deepEqual(a, { id: r1, employeeId: E.juma, date: eat(now - 10 * H), inAt: now - 10 * H, outAt: now - 2 * H, note: "forgot phone", source: "manual" });
    ok(await api.put(`/attendance/${r2}`, accountant, rec({ inAt: now - 74 * H, outAt: now - 70 * H })), 201);
    const open = uuid();
    ok(await api.put(`/attendance/${open}`, A.owner, rec({ inAt: now - H, outAt: null })), 201);
    err(await api.put(`/attendance/${uuid()}`, A.owner, rec({ inAt: now - H / 2, outAt: undefined })), 409, "already_in");
    ok(await api.put(`/attendance/${open}`, A.owner, rec({ inAt: now - H / 2, outAt: null })));          // the open one itself may change
    ok(await api.del(`/attendance/${open}`, A.owner));
    err(await api.del(`/attendance/${open}`, A.owner), 404, "not_found");
    err(await api.put(`/attendance/${r1}`, B.owner, rec({ employeeId: E.other })), 409, "id_conflict");
    err(await api.del(`/attendance/${r1}`, B.owner), 404, "not_found");
  });

  it("totals hours and days per person, with absences, within a range", async () => {
    const from = eat(now - 80 * H), to = eat(now);
    const off = uuid();
    ok(await api.put(`/books/absences/${off}`, A.owner, { employeeId: E.juma, fromDate: from, toDate: from, kind: "sick", paid: true }), 201);
    const v = ok(await api.get(`/attendance?from=${from}&to=${to}`, A.manager));
    assert.equal(v.from, from); assert.equal(v.to, to);
    const juma = v.people.find((p: any) => p.employeeId === E.juma), asha = v.people.find((p: any) => p.employeeId === E.asha);
    assert.equal(juma.hours, 12 * H); assert.equal(juma.days, 2); assert.equal(juma.open, undefined); assert.equal(juma.staffId, undefined);
    assert.equal(asha.staffId, A.ids.waiter); assert.equal(asha.days, 1); assert.equal(asha.job, "Waiter");
    assert.deepEqual(v.records.filter((r: any) => r.employeeId === E.juma).map((r: any) => r.id), [r2, r1]);
    assert.deepEqual(v.absences, [{ employeeId: E.juma, fromDate: from, toDate: from, kind: "sick" }]);
    // a clock-in shows as open, counting up to now
    ok(await api.post("/attendance/clock", A.waiter, { id: uuid(), action: "in" }), 201);
    const v2 = ok(await api.get(`/attendance?from=${from}&to=${to}`, accountant));
    assert.ok(v2.people.find((p: any) => p.employeeId === E.asha).open > 0);
    ok(await api.post("/attendance/clock", A.waiter, { id: uuid(), action: "out" }));
    // default range is this month
    const d = ok(await api.get("/attendance", A.owner));
    assert.equal(d.from, `${eat(Date.now()).slice(0, 7)}-01`); assert.equal(d.to.slice(0, 7), eat(Date.now()).slice(0, 7));
    // range limits
    ok(await api.get("/attendance?from=2026-01-01&to=2026-03-03", A.owner));                       // 62 days
    err(await api.get("/attendance?from=2026-01-01&to=2026-03-04", A.owner), 422, "invalid");     // 63
    err(await api.get("/attendance?from=2026-02-01&to=2026-01-31", A.owner), 422, "invalid");
    err(await api.get("/attendance?from=2026-02-30", A.owner), 422, "invalid");
    // tenancy
    const b = ok(await api.get(`/attendance?from=${from}&to=${to}`, B.owner));
    assert.deepEqual(b.records, []); assert.deepEqual(b.people.map((p: any) => p.employeeId), [E.other]);
  });

  it("a corrected clock record becomes manual; a note alone keeps it a clock record", async () => {
    const v = ok(await api.get(`/attendance?from=${eat(now - 80 * H)}&to=${eat(Date.now())}`, A.owner));
    const c = v.records.find((r: any) => r.employeeId === E.asha && r.outAt);
    assert.equal(ok(await api.put(`/attendance/${c.id}`, A.owner, { employeeId: E.asha, inAt: c.inAt, outAt: c.outAt, note: "ok" })).source, "clock");
    assert.equal(ok(await api.put(`/attendance/${c.id}`, A.owner, { employeeId: E.asha, inAt: c.inAt - 60_000, outAt: c.outAt })).source, "manual");
  });
});

describe("roles", () => {
  it("floor roles clock themselves but cannot read or change attendance", async () => {
    for (const t of [A.waiter, A.cashier, A.kitchen]) {
      ok(await api.get("/attendance/me", t));
      err(await api.get("/attendance", t), 403, "forbidden");
      err(await api.put(`/attendance/${uuid()}`, t, { employeeId: E.asha, inAt: Date.now() - H }), 403, "forbidden");
      err(await api.del(`/attendance/${uuid()}`, t), 403, "forbidden");
    }
    err(await api.get("/attendance"), 401, "unauthorized");
    ok(await api.get("/attendance", accountant));
    ok(await api.get("/attendance/me", accountant));
  });
});
