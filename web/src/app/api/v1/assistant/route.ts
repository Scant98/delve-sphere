import type { Step } from "@/lib/assistant";
import { answer, askBody, info, setClaude, switchBody } from "@/server/assistant";
import { tx } from "@/server/db";
import { BOOKS, json, OWNERS, route } from "@/server/http";

export const GET = route({ roles: BOOKS }, (c) => json(info(c.biz.id)));
/** Whether Claude may answer for this business: the owner's choice, because figures then go to Anthropic. */
export const PUT = route({ roles: OWNERS }, async (c) => { const b = await c.body(switchBody); return json(tx(() => setClaude(c.biz.id, b.on))); });
/** One JSON line per step, so the words can be read while they are written. */
export const POST = route({ roles: BOOKS }, async (c) => {
  const b = await c.body(askBody), stop = new AbortController(), enc = new TextEncoder();
  c.req.signal.addEventListener("abort", () => stop.abort());
  const body = new ReadableStream<Uint8Array>({
    async start(ctl) {
      const say = (s: Step) => { try { ctl.enqueue(enc.encode(`${JSON.stringify(s)}\n`)); } catch { /* the page is gone */ } };
      try { say({ step: "answer", answer: await answer(c, b, say, stop.signal) }); } catch (e) { console.error("[assistant]", e); say({ step: "answer", answer: { text: "That did not work. Please try again.", help: true } }); }
      try { ctl.close(); } catch { /* already closed */ }
    },
    cancel() { stop.abort(); },
  });
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
});
