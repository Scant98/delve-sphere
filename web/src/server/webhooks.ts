import { blocked, customers, inCustomer, lifecycle, registry } from "./platform.ts";
import { createHmac } from "node:crypto";
import http from "node:http";
import https from "node:https";
import { all, get, run, shared, RETENTION_MS } from "./db.ts";
import { guardedLookup, parseWebhookUrl } from "./ssrf.ts";

const BACKOFF = (process.env.WEBHOOK_BACKOFF_MS?.split(",").map(Number).filter((n) => n > 0))
  || [5_000, 30_000, 120_000, 600_000, 3_600_000, 21_600_000];
const TIMEOUT_MS = Number(process.env.WEBHOOK_TIMEOUT_MS) || 5000;
const LEASE_MS = TIMEOUT_MS + 25_000;   // a claimed delivery is invisible to other ticks until its lease expires (crash => retried)

export const sign = (secret: string, ts: number, body: string) => "sha256=" + createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");

interface Delivery { id: number; webhookId: string; type: string; body: string; attempts: number }

function post(urlStr: string, d: Delivery, secret: string): Promise<{ status: number } | { error: string }> {
  return new Promise((resolve) => {
    let u: URL;
    try { u = parseWebhookUrl(urlStr); } catch (e) { return resolve({ error: (e as Error).message }); }
    const ts = Date.now();
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(u, {
      method: "POST", lookup: guardedLookup as never, timeout: TIMEOUT_MS, agent: false,   // no redirects: we never follow, a 3xx is just "not 2xx"
      headers: {
        "Content-Type": "application/json", "Content-Length": Buffer.byteLength(d.body), "User-Agent": "DELVE-POS/1",
        "X-Delve-Event": d.type, "X-Delve-Timestamp": String(ts), "X-Delve-Signature": sign(secret, ts, d.body), "X-Delve-Delivery": String(d.id),
      },
    }, (res) => { res.resume(); res.on("end", () => resolve({ status: res.statusCode ?? 0 })); res.on("error", () => resolve({ status: res.statusCode ?? 0 })); });
    const hard = setTimeout(() => req.destroy(new Error("timeout")), TIMEOUT_MS);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (e) => { clearTimeout(hard); resolve({ error: e.message.slice(0, 200) }); });
    req.on("close", () => clearTimeout(hard));
    req.end(d.body);
  });
}

async function attempt(d: Delivery) {
  const hook = get<{ url: string; secret: string; active: number }>("SELECT url, secret, active FROM webhooks WHERE id = ?", d.webhookId);
  const now = Date.now();
  if (!hook || !hook.active) { run("UPDATE webhook_deliveries SET status = 'failed', lastError = 'webhook removed' WHERE id = ?", d.id); return; }
  const r = await post(hook.url, d, hook.secret);
  const ok = "status" in r && r.status >= 200 && r.status < 300;
  const attempts = d.attempts + 1;
  if (ok) run("UPDATE webhook_deliveries SET status = 'delivered', attempts = ?, lastStatus = ?, lastError = NULL, deliveredAt = ? WHERE id = ?", attempts, r.status, Date.now(), d.id);
  else if (attempts > BACKOFF.length) run("UPDATE webhook_deliveries SET status = 'failed', attempts = ?, lastStatus = ?, lastError = ? WHERE id = ?", attempts, "status" in r ? r.status : null, "error" in r ? r.error : `HTTP ${r.status}`, d.id);
  else run("UPDATE webhook_deliveries SET attempts = ?, lastStatus = ?, lastError = ?, nextAttemptAt = ? WHERE id = ?", attempts, "status" in r ? r.status : null, "error" in r ? r.error : `HTTP ${r.status}`, now + BACKOFF[attempts - 1], d.id);
}


export async function tick() {
  const state = shared();
  if (state.running || blocked()) return;
  state.running = true;
  try {
    const now = Date.now();
    const due = all<Delivery>("SELECT id, webhookId, type, body, attempts FROM webhook_deliveries WHERE status = 'pending' AND nextAttemptAt <= ? ORDER BY id LIMIT 20", now);
    // claim before sending: the lease makes a second tick/process skip it, so a delivery is never in flight twice
    const mine = due.filter((d) => Number(run("UPDATE webhook_deliveries SET nextAttemptAt = ? WHERE id = ? AND status = 'pending' AND nextAttemptAt <= ?", now + LEASE_MS, d.id, now).changes) === 1);
    await Promise.all(mine.map((d) => attempt(d).catch((e) => console.error("[webhook] attempt failed", e))));
  } catch (e) { console.error("[webhook] tick failed", e); }
  finally { state.running = false; }
}

export function maintenance(now = Date.now()) {
  const cutoff = now - RETENTION_MS;
  const m = get<{ m: number | null }>("SELECT MAX(seq) m FROM events WHERE at < ?", cutoff)?.m;
  if (m) {
    run("INSERT INTO meta (key, value) VALUES ('prunedThrough', ?) ON CONFLICT(key) DO UPDATE SET value = MAX(CAST(value AS INTEGER), CAST(excluded.value AS INTEGER))", String(m));
    run("DELETE FROM events WHERE at < ?", cutoff);
  }
  run("DELETE FROM webhook_deliveries WHERE status != 'pending' AND createdAt < ?", cutoff);
  run("DELETE FROM login_failures WHERE at < ?", now - 15 * 60_000);
}

/** Idempotent. Called from instrumentation.ts at boot and lazily by every API request. */
export function startBackground() {
  const S = shared();
  if (S.workerStarted) return;
  S.workerStarted = true;
  function sweep() {
    try {
      const now = Date.now();
      registry().prepare("DELETE FROM session_routes WHERE expiresAt<=?").run(now);
      registry().prepare("DELETE FROM login_failures WHERE at<?").run(now - 900000);
      for (const customer of customers()) {
        if (lifecycle(customer, now).blocked) continue;
        try {
          inCustomer(customer, () => {
            const state = shared();
            if (!state.workerStarted) {
              state.listeners.add(() => { void tick(); });
              state.workerStarted = true;
            }
            if (now >= Number(state.nextMaintenance ?? 0)) {
              maintenance(now);
              state.nextMaintenance = now + 3600000;
            }
            void tick();
          });
        } catch (e) { console.error("[customer worker]", customer.id, e); }
      }
    } catch (e) { console.error("[registry worker]", e); }
  }
  setInterval(sweep, 1000).unref();
  sweep();
}
