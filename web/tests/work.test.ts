import { after, before, it } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";
import { tenant, uuid, type Tenant } from "./fixtures.ts";
import { eatDate, eatDateToMs, DAY } from "../src/server/time.ts";
import { sha256 } from "../src/server/auth.ts";

let srv: Server, api: Api, a: Tenant, b: Tenant, accountant: string;
const emp = uuid(), other = uuid(), outside = uuid();
const day = eatDate(Date.now()), month = day.slice(0, 7);
const start = eatDateToMs(day) + 2 * DAY + 22 * 3600000;
const shift = { employeeId: emp, startsAt: start, endsAt: start + 8 * 3600000, note: "Night" };
const leave = { fromDate: eatDate(shift.endsAt), toDate: eatDate(shift.endsAt), kind: "annual" };
const person = (staffId: string | null, name = "Asha", salary = 500000) =>
  ({ staffId, name, salary, paye: true, nssf: true, startedOn: month + "-01", payTo: "Private" });
function expect(r: Res, status = 200, error?: string) {
  assert.equal(r.status, status, JSON.stringify(r.body));
  if (error) assert.equal(r.body.error, error);
  return r.body;
}
before(async () => {
  srv = await startServer("a", { TRUST_PROXY: "1" });
  api = client(srv);
  a = await tenant(api); b = await tenant(api, "retail", "Other");
  for (const t of [a, b]) expect(await api.post("/books/setup", t.owner, { from: month + "-01", balances: [] }));
  expect(await api.put("/books/people/" + emp, a.owner, person(a.ids.waiter)), 201);
  expect(await api.put("/books/people/" + other, a.owner, person(a.ids.manager, "Juma", 880000)), 201);
  expect(await api.put("/books/people/" + outside, b.owner, person(b.ids.cashier, "Other")), 201);
  expect(await api.put("/staff/" + uuid(), a.owner, { name: "Acc", role: "accountant", username: "acc", pin: "1234" }), 201);
  accountant = expect(await api.login(a.code, "acc", "1234")).token;
}, { timeout: 240000 });
after(() => cleanup(srv));

it("requires a current link and accepts only personal contact fields", async () => {
  expect(await api.get("/my-work"), 401);
  assert.equal(expect(await api.get("/my-work", a.cashier)).linked, false);
  expect(await api.patch("/my-work", a.cashier, { phone: "111" }), 409, "not_linked");
  expect(await api.post("/my-work/leave", a.cashier, leave), 409);
  for (const field of ["employeeId", "businessId", "salary", "staffId", "payTo", "pin", "role"])
    expect(await api.patch("/my-work", a.waiter, { phone: "123", [field]: other }), 400);
  expect(await api.patch("/my-work", a.waiter, { email: "bad" }), 400);
  expect(await api.patch("/my-work", a.waiter, { phone: "+255 123456789", email: "asha@example.com" }));
  const mine = expect(await api.get("/my-work?employeeId=" + other, a.waiter));
  assert.equal(mine.person.name, "Asha");
  assert.equal(mine.person.email, "asha@example.com");
  assert.doesNotMatch(JSON.stringify(mine), /Private|Juma|880000/);
  assert.equal(expect(await api.get("/my-work", a.manager)).person.phone, null);
  assert.equal(expect(await api.get("/my-work", b.cashier)).person.email, null);
  assert.equal(expect(await api.get("/my-work", a.waiter)).status, "pending");
});

it("isolates shared clock credentials, checks origins and preserves the regular POS clock", async () => {
  const body = { businessCode: a.code, username: "waiter", pin: "654321", clockOnly: true };
  expect(await api.post("/auth/login", undefined, body, { origin: "https://example.org" }), 403);
  const r = await api.post("/auth/login", undefined, body);
  const token = expect(r).token;
  assert.match(r.headers.get("set-cookie")!, /Max-Age=90/);
  for (const path of ["/my-work", "/snapshot", "/schedule"]) expect(await api.get(path, token), 403);
  expect(await api.post("/attendance/clock", token, { action: "in", id: uuid() }), 201);
  assert.ok(expect(await api.get("/my-work", a.waiter)).attendance.open);
  expect(await api.post("/attendance/clock", a.waiter, { action: "out", id: uuid() }));
  expect(await api.get("/me", undefined, { cookie: "delve_session=%" }), 401);
  expect(await api.post("/auth/logout", token, {}, { origin: "null" }), 403);
  expect(await api.post("/auth/logout", token));
  expect(await api.get("/attendance/me", token), 401);
});

it("scopes overnight assignments and reviews to authorized managers and the right tenant", async () => {
  const path = "/schedule/shifts/" + uuid();
  for (const t of [a.waiter, a.cashier, accountant]) {
    expect(await api.get("/schedule", t), 403);
    expect(await api.put(path, t, shift), 403);
  }
  expect(await api.put(path, a.manager, { ...shift, employeeId: outside }), 422);
  expect(await api.put(path, a.manager, { ...shift, endsAt: start }), 422);
  expect(await api.put(path, a.manager, shift), 201);
  expect(await api.put(path, a.manager, { ...shift, note: "Kitchen" }));
  expect(await api.put("/schedule/shifts/" + uuid(), a.owner, shift), 409, "overlap");
  expect(await api.del(path, b.owner), 404);
  expect(await api.put(path, b.owner, { ...shift, employeeId: outside }), 404);
  assert.equal(expect(await api.get("/my-work", a.waiter)).shifts[0].note, "Kitchen");
  assert.deepEqual(expect(await api.get("/my-work", a.manager)).shifts, []);
  assert.deepEqual(expect(await api.get("/schedule", b.owner)).shifts, []);
  expect(await api.post("/my-work/leave", a.waiter, { ...leave, paid: true }), 400);
  expect(await api.post("/my-work/leave", a.waiter, { ...leave, employeeId: other }), 400);
  const req = expect(await api.post("/my-work/leave", a.waiter, leave), 201);
  expect(await api.post("/my-work/leave", a.waiter, leave), 409, "pending_leave");
  const review = "/schedule/leave/" + req.id, decision = { status: "approved", paid: true };
  expect(await api.post(review, a.waiter, decision), 403);
  expect(await api.post(review, accountant, decision), 403);
  expect(await api.post(review, b.manager, decision), 404);
  expect(await api.post(review, a.manager, decision), 409, "scheduled");
  expect(await api.del(path, a.owner));
  const approved = expect(await api.post(review, a.manager, decision));
  expect(await api.post(review, a.owner, decision), 409, "decided");
  expect(await api.put(path, a.manager, shift), 409, "on_leave");
  const absences = expect(await api.get("/books/people", a.owner)).absences;
  assert.equal(absences.length, 1);
  assert.equal(absences[0].employeeId, emp);
  assert.equal(absences[0].id, approved.absenceId);
  assert.equal(expect(await api.get("/my-work", a.waiter)).leave[0].paid, true);
  assert.deepEqual(expect(await api.get("/my-work", a.manager)).leave, []);
  assert.deepEqual(expect(await api.get("/schedule", b.owner)).leave, []);
  expect(await api.del("/books/absences/" + approved.absenceId, accountant), 403);
  expect(await api.put("/books/absences/" + approved.absenceId, a.owner, { ...leave, employeeId: other, paid: true }), 409, "approved_leave");
  expect(await api.del("/books/absences/" + approved.absenceId, a.owner));
  assert.equal(expect(await api.get("/my-work", a.waiter)).leave[0].status, "cancelled");
});

it("forbids self-review and keeps declined requests out of payroll", async () => {
  const req = expect(await api.post("/my-work/leave", a.manager, leave), 201);
  const path = "/schedule/leave/" + req.id;
  expect(await api.post(path, a.manager, { status: "approved", paid: true }), 403);
  expect(await api.post(path, a.owner, { status: "declined", reply: "Please reschedule" }));
  assert.equal(expect(await api.get("/my-work", a.manager)).leave[0].reply, "Please reschedule");
  assert.equal(expect(await api.get("/books/people", a.owner)).absences.length, 0);
});

it("posts approved unpaid days, exposes only personal recorded slips, honors payroll locks and reversals", async () => {
  const request = { kind: "unpaid", fromDate: day, toDate: day };
  const path = "/schedule/leave/" + expect(await api.post("/my-work/leave", a.waiter, request), 201).id;
  expect(await api.post(path, a.owner, { status: "approved", paid: true }), 422);
  expect(await api.post(path, a.owner, { status: "approved", paid: false }));
  const entry = expect(await api.post("/books/payroll", a.owner, { id: uuid(), month, account: "1000" }), 201);
  const mine = expect(await api.get("/my-work", a.waiter));
  assert.equal(mine.status, "paid");
  assert.equal(mine.slips.length, 1);
  assert.equal(mine.slips[0].employeeId, emp);
  assert.equal(mine.slips[0].unpaidDays, 1);
  assert.ok(mine.slips[0].cut > 0);
  assert.doesNotMatch(JSON.stringify(mine), /Private|Juma|880000|entryId|runId/);
  assert.deepEqual(expect(await api.get("/my-work", b.cashier)).slips, []);
  expect(await api.get("/books/payroll", a.waiter), 403);
  const late = expect(await api.post("/my-work/leave", a.manager, request), 201);
  expect(await api.post("/schedule/leave/" + late.id, a.owner, { status: "approved", paid: false }), 409, "already_paid");
  assert.equal(expect(await api.get("/my-work", a.manager)).leave[0].status, "pending");
  expect(await api.post("/books/entries/" + entry.id + "/reverse", a.owner, { id: uuid(), reason: "Correction" }), 201);
  assert.deepEqual(expect(await api.get("/my-work", a.waiter)).slips, []);
  expect(await api.put("/books/people/" + emp, a.owner, person(null)));
  assert.equal(expect(await api.get("/my-work", a.waiter)).linked, false);
});

it("requires fresh PIN login for sensitive requests without expiring the POS session", async () => {
  const db = new DatabaseSync(join(srv.dataDir, "customers", a.businessId + ".db"));
  db.prepare("UPDATE sessions SET createdAt=? WHERE tokenHash=?").run(Date.now() - 16 * 60000, sha256(a.manager));
  db.close();
  for (const path of ["/schedule", "/my-work", "/books/people", "/books/payroll"])
    expect(await api.get(path, a.manager), 403, "reauth_required");
  expect(await api.patch("/my-work", a.manager, { phone: "1234" }), 403, "reauth_required");
  expect(await api.post("/books/payroll", a.manager, {}), 403, "reauth_required");
  expect(await api.get("/snapshot", a.manager));
  expect(await api.get("/attendance/me", a.manager));
  const fresh = expect(await api.login(a.code, "manager", "654321")).token;
  expect(await api.get("/my-work", fresh));
});
