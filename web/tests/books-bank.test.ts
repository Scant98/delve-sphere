/* eslint-disable @typescript-eslint/no-explicit-any */
// Bank statement reconciliation (SPEC §11 "Bank statement"): the CSV reading, then the API against the real app.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { chunkLines, findHeader, guessMapping, parseAmount, parseCsv, parseDate, toLines } from "../src/lib/bank.ts";
import { cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";
import { tenant, uuid, type Tenant } from "./fixtures.ts";

describe("reading a statement file", () => {
  it("parses CSV: quotes, commas and newlines inside quotes, CRLF, BOM, blank rows", () => {
    assert.deepEqual(parseCsv('﻿Date,Details,Amount\r\n01/11/2026,"Rent, November","-1,250,000.00"\r\n\r\n02/11/2026,"He said ""hi""\nthere",500\n'), [
      ["Date", "Details", "Amount"], ["01/11/2026", "Rent, November", "-1,250,000.00"], ["02/11/2026", 'He said "hi"\nthere', "500"],
    ]);
    assert.deepEqual(parseCsv("a,b\n1,"), [["a", "b"], ["1", ""]]);
  });
  it("parses amounts: thousands separators, minus, brackets, decimals rounded", () => {
    const v: [string, number | null][] = [["1,250,000.00", 1_250_000], ["-500", -500], ["(500)", -500], ["(1,000.50)", -1001], ["TZS 2,000", 2000], ["+75", 75], ["12.49", 12], ["", null], [" ", null], ["-", null]];
    for (const [s, n] of v) assert.equal(parseAmount(s), n, s);
    for (const s of ["abc", "1,23", "1.2.3", "12,34,567"]) assert.ok(Number.isNaN(parseAmount(s)), s);
  });
  it("parses dates in the four formats and refuses impossible ones", () => {
    const v: [string, string | null][] = [["2026-11-05", "2026-11-05"], ["05/11/2026", "2026-11-05"], ["5-11-2026", "2026-11-05"], ["05 Nov 2026", "2026-11-05"], ["5-Nov-2026", "2026-11-05"],
      ["05 November 2026", "2026-11-05"], ["2026-11-05 14:30:00", "2026-11-05"], ["31/02/2026", null], ["2026-13-01", null], ["05 Foo 2026", null], ["11/2026", null], ["", null]];
    for (const [s, d] of v) assert.equal(parseDate(s), d, s);
  });
  it("guesses columns from header names and skips the lines above the table", () => {
    assert.deepEqual(guessMapping(["Transaction Date", "Value Date", "Narration", "Debit", "Credit", "Balance", "Ref"]), { date: 0, description: 2, amount: -1, moneyIn: 4, moneyOut: 3, ref: 6 });
    assert.deepEqual(guessMapping(["Value Date", "Details", "Withdrawal", "Deposit", "Reference", "Txn Date"]), { date: 5, description: 1, amount: -1, moneyIn: 3, moneyOut: 2, ref: 4 });
    assert.deepEqual(guessMapping(["Date", "Description", "Amount", "Reference"]), { date: 0, description: 1, amount: 2, moneyIn: -1, moneyOut: -1, ref: 3 });
    assert.equal(findHeader([["Account", "0150123"], ["Period", "Nov 2026"], ["Date", "Details", "Debit", "Credit"], ["01/11/2026", "x", "", "5"]]), 2);
  });
  it("turns rows into lines with reasons for the ones it cannot read", () => {
    const rows = parseCsv("Date,Details,Debit,Credit,Ref\n01/11/2026,Rent,\"400,000.00\",,R1\n02/11/2026,Takings,,\"(1,000)\",\n03/11/2026,Opening balance,,,\nsoon,x,5,,\n04/11/2026,Junk,abc,,");
    const r = toLines(rows, 0, guessMapping(rows[0]));
    assert.deepEqual(r.lines, [{ date: "2026-11-01", description: "Rent", amount: -400_000, ref: "R1" }, { date: "2026-11-02", description: "Takings", amount: 1000 }]);
    assert.deepEqual(r.errors.map((e) => [e.row, e.reason]), [[4, "No amount"], [5, "“soon” is not a date"], [6, "“abc” is not an amount"]]);
  });
  it("chunks without splitting repeats of the same line", () => {
    const l = (d: string, n: number) => ({ date: d, description: "x", amount: n });
    const c = chunkLines([l("2026-11-01", 1), l("2026-11-02", 2), l("2026-11-01", 1), l("2026-11-03", 3)], 2);
    assert.deepEqual(c.map((x) => x.map((y) => y.amount)), [[1, 1], [2, 3]]);
  });
});

let srv: Server, api: Api, A: Tenant, B: Tenant, accountant: string;
const ok = (r: Res, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const err = (r: Res, status: number, code: string) => { assert.equal(r.status, status, JSON.stringify(r.body)); assert.equal(r.body.error, code, JSON.stringify(r.body)); };
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const prev = (() => { const [y, m] = today().split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; })();
const P = (d: number) => `${prev}-${String(d).padStart(2, "0")}`;
const books = (method: string, p: string, token: string, body: unknown = {}) => api.call(method, `/books${p}`, { token, ...(method === "GET" ? {} : { body }) });
const view = async (t = A.owner, acc = "1000") => ok(await books("GET", `/bank?account=${acc}`, t));
const act = (lineId: string, body: unknown, t = A.owner) => books("POST", `/bank/lines/${lineId}`, t, body);
const money = async (kind: "in" | "out", date: string, code: string, amount: number, memo: string) => {
  const id = uuid();
  ok(await books("POST", "/money", A.owner, { id, kind, date, account: "1000", code, amount, memo }), 201);
  return id;
};
const line = (v: any, description: string) => v.lines.find((l: any) => l.description === description);

before(async () => {
  srv = await startServer("a", { TRUST_PROXY: "1" });
  api = client(srv);
  A = await tenant(api, "restaurant", "Alpha Grill");
  B = await tenant(api, "retail", "Bravo Duka");
  const id = uuid();
  ok(await api.put(`/staff/${id}`, A.owner, { name: "Acc", username: "acc", role: "accountant", pin: "654321" }), 201);
  accountant = ok(await api.login(A.code, "acc", "654321")).token;
  for (const t of [A, B]) ok(await books("POST", "/setup", t.owner, { from: P(1), balances: [{ code: "1000", amount: 1_000_000 }, { code: "3000", amount: 1_000_000 }] }));
}, { timeout: 300_000 });
after(() => cleanup(srv));

const STATEMENT = [
  { date: P(11), description: "RENT NOV", amount: -400_000, ref: "CHQ 101" },
  { date: P(8), description: "TRANSFER", amount: -50_000 },
  { date: P(20), description: "DEPOSIT", amount: 200_000 },
  { date: P(12), description: "CHARGES", amount: -3_000 },
  { date: P(12), description: "CHARGES", amount: -3_000 },
  { date: P(13), description: "Junk", amount: -7_777 },
];
let rent: string, early: string, late: string, capital: string;

describe("bank statement over the API", () => {
  it("is for books people only: waiter and cashier 403, accountant allowed", async () => {
    for (const t of [A.waiter, A.cashier, A.kitchen]) {
      err(await books("GET", "/bank", t), 403, "forbidden");
      err(await books("POST", "/bank/import", t, { account: "1000", lines: STATEMENT }), 403, "forbidden");
      err(await act(uuid(), { action: "ignore" }, t), 403, "forbidden");
    }
    const v = ok(await books("GET", "/bank", accountant));
    assert.equal(v.account, "1000"); assert.ok(v.accounts.some((a: any) => a.code === "1031")); assert.equal(v.lines.length, 0); assert.deepEqual(v.unmatchedLedger, []);
    err(await books("GET", "/bank?account=6100", A.owner), 422, "invalid");
    err(await books("POST", "/bank/import", A.owner, { account: "1000", lines: [] }), 400, "invalid");
    err(await books("POST", "/bank/import", A.owner, { account: "1000", lines: [{ date: P(3), description: "x", amount: 0 }] }), 400, "invalid");
  });

  it("imports, ticks by itself within 3 days (closest date wins), and skips what is already there", async () => {
    rent = await money("out", P(10), "6100", 400_000, "Rent");
    early = await money("out", P(5), "6100", 50_000, "Transfer A");
    late = await money("out", P(9), "6100", 50_000, "Transfer B");
    capital = await money("in", P(15), "3000", 200_000, "Owner put in");
    assert.deepEqual(ok(await books("POST", "/bank/import", A.manager, { account: "1000", lines: STATEMENT })), { added: 6, skipped: 0, matched: 2 });
    const v = await view();
    assert.equal(line(v, "RENT NOV").match.entryId, rent); assert.equal(line(v, "RENT NOV").ref, "CHQ 101");
    assert.equal(line(v, "TRANSFER").match.entryId, late);                    // 1 day beats 3 days
    assert.equal(line(v, "DEPOSIT").status, "unmatched");                     // 5 days away
    assert.deepEqual(v.counts, { unmatched: 4, matched: 2, ignored: 0 });
    assert.equal(v.statementBalance, -400_000 - 50_000 + 200_000 - 6_000 - 7_777);
    assert.equal(v.ledgerBalance, 1_000_000 - 500_000 + 200_000);
    assert.deepEqual(v.unmatchedLedger.map((l: any) => [l.entryId, l.amount]), [[capital, 200_000]]);   // the P-05 transfer is before the statement
    assert.deepEqual(v.lines.map((l: any) => l.date), [...v.lines.map((l: any) => l.date)].sort().reverse());

    assert.deepEqual(ok(await books("POST", "/bank/import", A.owner, { account: "1000", lines: STATEMENT })), { added: 0, skipped: 6, matched: 0 });
    // An overlapping statement: one CHARGES line is the first of that pair, so it is already there; the SMS fee is new.
    assert.deepEqual(ok(await books("POST", "/bank/import", A.owner, { account: "1000", lines: [STATEMENT[3], STATEMENT[5], { date: P(14), description: "SMS FEE", amount: -1_000 }] })), { added: 1, skipped: 2, matched: 0 });
    // A second transfer the same day now finds the one 3 days before it.
    assert.deepEqual(ok(await books("POST", "/bank/import", A.owner, { account: "1000", lines: [{ date: P(8), description: "TRANSFER 2", amount: -50_000 }] })), { added: 1, skipped: 0, matched: 1 });
    assert.equal(line(await view(), "TRANSFER 2").match.entryId, early);
  });

  it("ticks and unticks by hand; amounts must agree", async () => {
    const v = await view(), dep = line(v, "DEPOSIT"), fee = line(v, "SMS FEE"), cap = v.unmatchedLedger.find((l: any) => l.entryId === capital);
    err(await act(fee.id, { action: "match", entryId: capital, n: cap.n }), 422, "invalid");
    err(await act(dep.id, { action: "match", entryId: capital, n: cap.n === 0 ? 1 : 0 }), 422, "invalid");      // the other side of that entry
    const m = ok(await act(dep.id, { action: "match", entryId: capital, n: cap.n }, accountant));
    assert.equal(m.status, "matched"); assert.equal(m.match.memo, "Owner put in"); assert.equal(m.match.date, P(15));
    ok(await act(dep.id, { action: "match", entryId: capital, n: cap.n }));                                       // same tick again: no change
    err(await act(dep.id, { action: "match", entryId: rent, n: 1 }), 409, "already_matched");
    assert.equal((await view()).unmatchedLedger.length, 0);
    assert.equal(ok(await act(dep.id, { action: "unmatch" })).status, "unmatched");
    assert.equal((await view()).unmatchedLedger.length, 1);
    ok(await act(dep.id, { action: "match", entryId: capital, n: cap.n }));
    err(await act(uuid(), { action: "ignore" }), 404, "not_found");
    err(await act(dep.id, { action: "nope" }), 400, "invalid");
  });

  it("ignores and brings back", async () => {
    const v = await view(), junk = line(v, "Junk");
    err(await act(line(v, "RENT NOV").id, { action: "ignore" }), 409, "already_matched");
    assert.equal(ok(await act(junk.id, { action: "ignore" })).status, "ignored");
    err(await act(junk.id, { action: "match", entryId: rent, n: 1 }), 422, "invalid");
    assert.equal((await view()).counts.ignored, 1);
    assert.equal(ok(await act(junk.id, { action: "restore" }, accountant)).status, "unmatched");
  });

  it("records a line as money out and ticks it against the new entry", async () => {
    const v = await view(), fee = line(v, "SMS FEE"), id = uuid();
    err(await act(fee.id, { action: "post", entryId: uuid(), code: "4000", memo: "x" }), 422, "invalid");
    const body = { action: "post", entryId: id, code: "6300", memo: "SMS charges" };
    const r = ok(await act(fee.id, body), 201);
    assert.equal(r.status, "matched"); assert.equal(r.match.entryId, id);
    ok(await act(fee.id, body));                                                                                   // replay
    const e = ok(await books("GET", `/entries/${id}`, A.owner));
    assert.equal(e.date, P(14)); assert.equal(e.source, "money");
    assert.deepEqual(e.lines.map((l: any) => [l.code, l.amount]), [["6300", 1000], ["1000", -1000]]);
    const after = await view();
    assert.equal(after.ledgerBalance, v.ledgerBalance - 1000); assert.equal(after.counts.matched, v.counts.matched + 1);
    err(await act(fee.id, { action: "post", entryId: uuid(), code: "6300", memo: "again" }), 409, "already_matched");
    err(await act(line(after, "CHARGES").id, { action: "post", entryId: rent, code: "6300", memo: "reuse" }), 409, "id_conflict");
    // Reversing what was recorded unticks the line.
    ok(await books("POST", `/entries/${id}/reverse`, A.owner, { id: uuid(), reason: "wrong" }), 201);
    assert.equal(line(await view(), "SMS FEE").status, "unmatched");
  });

  it("another business cannot see or touch any of it", async () => {
    const mine = await view(), dep = line(mine, "DEPOSIT");
    const theirs = await view(B.owner);
    assert.equal(theirs.lines.length, 0); assert.doesNotMatch(JSON.stringify(theirs), /RENT NOV|Owner put in/);
    for (const a of [{ action: "ignore" }, { action: "unmatch" }, { action: "post", entryId: uuid(), code: "6300", memo: "x" }]) err(await act(dep.id, a, B.owner), 404, "not_found");
    ok(await books("POST", "/bank/import", B.owner, { account: "1000", lines: [{ date: P(15), description: "B DEPOSIT", amount: 200_000 }] }));
    const b = line(await view(B.owner), "B DEPOSIT");
    assert.equal(b.status, "unmatched");                                                                            // A's matching entry is not a candidate
    err(await act(b.id, { action: "match", entryId: capital, n: 0 }, B.owner), 404, "not_found");
    assert.equal(line(await view(), "DEPOSIT").status, "matched");
  });

  it("refuses to record into a closed month, but still ticks there", async () => {
    ok(await books("POST", "/close", A.owner, { month: prev }));
    const v = await view(), charge = v.lines.filter((l: any) => l.description === "CHARGES");
    err(await act(charge[0].id, { action: "post", entryId: uuid(), code: "6300", memo: "Charges" }), 409, "month_closed");
    assert.equal(ok(await act(charge[0].id, { action: "ignore" })).status, "ignored");
    ok(await act(charge[0].id, { action: "restore" }));
  });
});
