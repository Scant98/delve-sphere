/* eslint-disable @typescript-eslint/no-explicit-any */
// Delve AI over HTTP against the real app, with a stand-in for Claude's API: who answers what, what leaves the server, and what happens when Claude fails or invents.
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server as Http } from "node:http";
import { cleanup, client, startServer, type Api, type Res, type Server } from "./harness.ts";
import { item, tenant, uuid, type Tenant } from "./fixtures.ts";

let srv: Server, api: Api, A: Tenant, B: Tenant, fake: Http, calls: any[] = [], mode = "say";
const ok = (r: Res, status = 200) => { assert.equal(r.status, status, JSON.stringify(r.body)); return r.body; };
const ask = async (token: string, question: string, history: object[] = []) => {
  const r = await fetch(`${srv.base}/api/v1/assistant`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ question, history }) });
  assert.equal(r.status, 200); const steps = (await r.text()).trim().split("\n").map((l) => JSON.parse(l)), last = steps.at(-1);
  assert.equal(last.step, "answer"); return { steps, a: last.answer };
};
/** Speaks the streaming format of the Messages API. */
function talk(res: any, blocks: any[], stop: string) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  const e = (d: any) => res.write(`event: ${d.type}\ndata: ${JSON.stringify(d)}\n\n`);
  e({ type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "claude-test", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
  blocks.forEach((b, index) => {
    if (b.text) { e({ type: "content_block_start", index, content_block: { type: "text", text: "" } }); for (const p of b.text.match(/[^]{1,12}/g)) e({ type: "content_block_delta", index, delta: { type: "text_delta", text: p } }); }
    else { e({ type: "content_block_start", index, content_block: { type: "tool_use", id: `toolu_${calls.length}_${index}`, name: "delve_records", input: {} } }); e({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.tool) } }); }
    e({ type: "content_block_stop", index });
  });
  e({ type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 5 } }); e({ type: "message_stop" }); res.end();
}

before(async () => {
  fake = createServer((req, res) => {
    let s = ""; req.on("data", (d) => { s += d; }); req.on("end", () => {
      const b = JSON.parse(s); calls.push({ ...b, key: String(req.headers["x-api-key"] ?? req.headers.authorization).replace("Bearer ", "") });
      const done = b.messages.at(-1).content, results = Array.isArray(done) ? done.filter((x: any) => x.type === "tool_result") : [];
      if (mode === "down") { res.writeHead(500, { "content-type": "application/json" }); return res.end('{"type":"error","error":{"type":"api_error","message":"x"}}'); }
      if (mode === "refuse") return talk(res, [{ text: "No" }], "refusal");
      const mine = b.tools?.some((t: any) => t.name === "delve_records");
      if (mine && !results.length) return talk(res, [{ tool: { topic: mode === "odd" ? "secrets" : "today" } }], "tool_use");
      if (mine) { const r = JSON.stringify(results[0].content); return talk(res, [{ text: mode === "invent" ? "You made TZS 98,765,432." : results[0].is_error ? "I could not look that up." : `**From the records:** ${/TZS [\d,]+/.exec(r)?.[0] ?? "nothing"}` }], "end_turn"); }
      return talk(res, [{ text: "**Nairobi** is the capital of Kenya." }], "end_turn");
    });
  });
  await new Promise<void>((r) => fake.listen(0, "127.0.0.1", () => r()));
  srv = await startServer("assistant", { ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: `http://127.0.0.1:${(fake.address() as { port: number }).port}` });
  api = client(srv); A = await tenant(api, "restaurant", "Alpha Grill"); B = await tenant(api, "restaurant", "Beta Grill");
  const p = Object.values(A.product)[0] as any, id = uuid();
  ok(await api.post("/orders", A.waiter, { id, type: "dine_in", tableId: A.tableId, items: [{ ...item(A, Object.keys(A.product)[0]), qty: 3 }] }), 201);
  const o = ok(await api.get(`/orders/${id}`, A.owner)); assert.ok(p && o.total > 0);
  ok(await api.post(`/orders/${id}/payments`, A.cashier, { id: uuid(), method: "cash", amount: o.total }), 201);
}, { timeout: 300_000 });
after(async () => { await cleanup(srv); fake.close(); });

describe("our own answers", () => {
  it("every kind of question gets an answer from the records, in both languages, and nothing is sent to Claude", async () => {
    calls = [];
    for (const q of ["What needs me today?", "How much did we make yesterday?", "How much today?", "Compare this month with the one before", "Sales this week", "Why did sales change?", "What sells best?", "What sells worst?", "Who sold the most, which waiter?", "When are we busiest?", "What do you expect for the next 7 days?", "Which ingredients run out?", "How much stock should I buy?", "Any unusual discounts or voids?", "Which costs went up?", "Any guest complaints?", "Make the weekly report", "Jana tuliingiza kiasi gani?", "Viungo gani vitaisha?", "Mauzo ya wiki hii"]) {
      const { a } = await ask(A.owner, q); assert.ok(a.text && !a.claude && !a.help, `${q}: ${JSON.stringify(a)}`); assert.doesNotMatch(JSON.stringify(a), /NaN|undefined|Infinity/, q);
    }
    assert.equal(calls.length, 0);
    assert.match((await ask(A.owner, "How much today?")).a.text, /^You took TZS [\d,]+ so far today/); assert.match((await ask(A.owner, "Leo tumeuza kiasi gani?")).a.text, /^Uliingiza/);
  });
  it("one business never sees another's figures", async () => { assert.match((await ask(B.owner, "How much today?")).a.text, /No paid orders/); });
  it("the till's people and strangers are turned away", async () => {
    for (const t of [A.waiter, A.cashier, A.kitchen]) assert.equal((await api.post("/assistant", t, { question: "How much today?" })).status, 403);
    assert.equal((await api.post("/assistant", "nobody", { question: "x" })).status, 401); assert.equal((await api.post("/assistant", A.owner, { question: " " })).status, 400);
  });
});

describe("Claude", () => {
  it("is off until the owner allows it", async () => {
    calls = []; assert.deepEqual(ok(await api.get("/assistant", A.manager)), { offered: true, on: false });
    const { a } = await ask(A.owner, "What is the capital of Kenya?"); assert.ok(a.help); assert.match(a.text, /not switched on/); assert.equal(calls.length, 0);
    assert.equal((await api.put("/assistant", A.manager, { on: true })).status, 403); assert.deepEqual(ok(await api.put("/assistant", A.owner, { on: true })), { offered: true, on: true }); assert.equal(ok(await api.get("/assistant", B.owner)).on, false);
  });
  it("answers a general question without the business's figures, and its words arrive as they are written", async () => {
    calls = []; const { a, steps } = await ask(A.owner, "What is a slogan for a grill house?", [{ role: "user", text: "How much today?" }, { role: "assistant", text: "You took TZS 24,000" }]);
    assert.equal(a.text, "Nairobi is the capital of Kenya."); assert.ok(a.claude && a.general); assert.ok(steps.filter((s) => s.step === "text").length > 1);
    assert.equal(calls.length, 1); assert.equal(calls[0].key, "test-key"); assert.equal(calls[0].model, "claude-opus-5-6"); assert.equal(calls[0].thread, undefined); assert.doesNotMatch(JSON.stringify(calls[0]), /24,000|delve_records/);
  });
  it("looks things up for a question in between, and only through the one tool", async () => {
    calls = []; const { a, steps } = await ask(A.owner, "How can we improve our lunch service?"); assert.match(a.text, /^From the records: TZS [\d,]+$/); assert.match(a.source, /from your records: Today/); assert.ok(!a.general); assert.ok(steps.some((s) => s.step === "look")); assert.equal(calls.length, 2);
    mode = "odd"; assert.match((await ask(A.owner, "How can we improve our lunch service?")).a.text, /could not look/); mode = "say";
  });
  it("a figure that is in no record is not shown: our own answer stands", async () => { mode = "invent"; const { a } = await ask(A.owner, "How can we improve our lunch service?"); assert.doesNotMatch(a.text, /98,765/); assert.match(a.text, /^You took TZS/); mode = "say"; });
  it("when it fails or refuses, the records still answer and the rest says so", async () => {
    mode = "down"; assert.match((await ask(A.owner, "What is the capital of Kenya?")).a.text, /did not answer/); assert.match((await ask(A.owner, "Explain why sales dropped this week")).a.text, /two weeks of sales|Sales of the last/);
    mode = "refuse"; assert.match((await ask(A.owner, "What is the capital of Kenya?")).a.text, /cannot help/); mode = "say";
  });
  it("stops at 40 questions an hour for one business, while the records go on answering", async () => {
    let busy = 0; for (let i = 0; i < 42 && !busy; i++) if (/Too many/.test((await ask(A.owner, "What is the capital of Kenya?")).a.text)) busy = i + 1;
    assert.ok(busy > 0); assert.match((await ask(A.owner, "How much today?")).a.text, /^You took/);
  });
});
