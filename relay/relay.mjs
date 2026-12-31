#!/usr/bin/env node
// DELVE local relay: runs on a small computer inside the café and passes orders between the tills when the internet is down.
// It never talks to the DELVE server and never decides anything about money. Each device still sends its own work to the server itself,
// under the same ids, when the internet returns; that is why nothing can be recorded twice. No packages: Node 20 or newer is enough.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unwatchFile, watchFile, writeSync } from "node:fs";
import { createServer as plain } from "node:http";
import { createServer as secure } from "node:https";
import path from "node:path";
import { pathToFileURL } from "node:url";

const KEEP_MS = 48 * 3600_000, MOST = 20_000, WAIT_MS = 25_000, MAX_BODY = 262_144;
const SELL = ["create", "add", "update", "send", "bill", "status", "promise"], ALL = [...SELL, "pay", "ask", "unask", "discount", "void", "deliver"];
/** What each job may pass on. The server applies its own, stricter rules later. */
const MAY = { kitchen: ["status"], waiter: SELL, cashier: ALL, manager: ALL, owner: ALL };
const isId = (x) => typeof x === "string" && /^[\w-]{8,64}$/.test(x);

/** A pass is signed by the DELVE server and can be checked here without internet. */
export function readPass(token, secret, now = Date.now()) {
  const [body, sig, more] = String(token ?? "").split(".");
  if (!body || !sig || more !== undefined) return null;
  const want = createHmac("sha256", secret).update(body).digest(), got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try { const p = JSON.parse(Buffer.from(body, "base64url").toString()); return p.exp > now && MAY[p.role] && isId(p.staff) ? p : null; } catch { return null; }
}

/** Everything that was passed on, in one numbered list. A line is on the disk before anyone is told it was received. */
class Log {
  constructor(dir) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    this.file = path.join(dir, "relay.jsonl"); this.epoch = randomUUID(); this.seq = 0; this.list = []; this.seen = new Set();
    if (existsSync(this.file)) for (const line of readFileSync(this.file, "utf8").split("\n")) {
      if (!line) continue;
      let x; try { x = JSON.parse(line); } catch { continue; }   // the last line of a power cut
      if (x.epoch) { this.epoch = x.epoch; this.seq = Math.max(this.seq, x.seq ?? 0); } else { this.list.push(x); this.seq = Math.max(this.seq, x.n); }
    }
    this.tidy(Date.now());
  }
  /** Drops what is older than two days and writes the file afresh. The numbering goes on. */
  tidy(now) {
    this.list = this.list.filter((x) => now - x.at < KEEP_MS).slice(-MOST);
    this.seen = new Set(this.list.map((x) => `${x.k}:${x.id}`));
    const next = `${this.file}.new`, fd = openSync(next, "w", 0o600);
    writeSync(fd, [{ epoch: this.epoch, seq: this.seq }, ...this.list].map((x) => JSON.stringify(x)).join("\n") + "\n"); fsyncSync(fd); closeSync(fd);
    renameSync(next, this.file);
    if (this.fd !== undefined) closeSync(this.fd);
    this.fd = openSync(this.file, "a", 0o600);
  }
  add(rows) {
    const fresh = [];
    for (const x of rows) { const key = `${x.k}:${x.id}`; if (this.seen.has(key)) continue; this.seen.add(key); fresh.push({ n: this.seq + fresh.length + 1, ...x }); }
    if (!fresh.length) return false;
    try { writeSync(this.fd, fresh.map((x) => JSON.stringify(x)).join("\n") + "\n"); fsyncSync(this.fd); }
    catch (e) { for (const x of fresh) this.seen.delete(`${x.k}:${x.id}`); throw e; }
    this.list.push(...fresh); this.seq += fresh.length;
    return true;
  }
  after(n) { return this.list.filter((x) => x.n > n).slice(0, 500); }
}

/** A cheap shape check: the devices apply these, so nonsense stops here. */
function row(o, pass, device, now) {
  if (!isId(o?.id) || !o.op || typeof o.op !== "object" || !MAY[pass.role].includes(o.op.t) || !isId(o.op.orderId)) return null;
  if (["create", "add"].includes(o.op.t) && !(Array.isArray(o.op.items) && o.op.items.length <= 100 && o.op.items.every((i) => isId(i?.id) && Number.isInteger(i.qty) && Number.isInteger(i.unitPrice) && typeof i.name === "string"))) return null;
  return { k: "op", id: o.id, at: now, device, staff: pass.staff, name: pass.name, role: pass.role, op: o.op };
}

/** @param {{ secret: string, origin: string, dir: string, port?: number, host?: string, cert?: string, key?: string }} options */
export function startRelay({ secret, origin, dir, port = 8443, host = "0.0.0.0", cert, key }) {
  if (!secret || secret.length < 32) throw new Error("RELAY_SECRET is missing. Copy it from DELVE: Settings, Local relay.");
  const log = new Log(dir), waiting = new Set(), origins = origin.split(",").map((s) => s.trim());
  const wake = () => { for (const f of [...waiting]) f(); };
  const handle = async (req, res) => {
    const from = req.headers.origin, end = (status, body) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); res.end(body === undefined ? undefined : JSON.stringify(body)); };
    res.setHeader("vary", "origin");
    if (from) {
      if (!origins.includes(from)) return end(403, { error: "origin" });
      res.setHeader("access-control-allow-origin", from); res.setHeader("access-control-allow-headers", "authorization, content-type");
      res.setHeader("access-control-allow-methods", "POST"); res.setHeader("access-control-max-age", "600"); res.setHeader("access-control-allow-private-network", "true");
    }
    if (req.method === "OPTIONS") return end(204);
    if (req.method === "GET" && req.url === "/health") return end(200, { ok: true });
    if (req.method !== "POST" || req.url !== "/sync") return end(404, { error: "not_found" });
    const pass = readPass(/^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1], secret);
    if (!pass) return end(401, { error: "unauthorized" });
    let text = "", size = 0;
    req.setEncoding("utf8");
    for await (const part of req) { size += Buffer.byteLength(part); if (size > MAX_BODY) return end(413, { error: "too_large" }); text += part; }
    let b; try { b = JSON.parse(text); } catch { return end(400, { error: "invalid" }); }
    if (!isId(b?.device) || !Number.isInteger(b.since) || ![b.ops, b.marks].every((l) => Array.isArray(l) && l.length <= 200)) return end(400, { error: "invalid" });
    const now = Date.now(), ops = b.ops.map((o) => row(o, pass, b.device, now)), marks = b.marks.filter((m) => ["done", "gone", "ack"].includes(m?.k) && isId(m.id)).map((m) => ({ k: m.k, id: m.id, at: now, device: b.device, ...(Number.isInteger(m.when) ? { when: m.when } : {}) }));
    if (log.add([...ops.filter(Boolean), ...marks])) wake();
    // A new or replaced box starts a new list: the device then sends its waiting work again.
    const since = b.epoch === log.epoch && b.since <= log.seq ? b.since : 0;
    const answer = () => { const rows = log.after(since); return { epoch: log.epoch, since, rows, seq: rows.length === 500 ? rows[499].n : log.seq }; };
    if (b.wait && since === b.since && !b.ops.length && !b.marks.length && !log.after(since).length) await new Promise((r) => {
      const done = () => { clearTimeout(t); waiting.delete(done); req.socket.off("close", done); r(); }, t = setTimeout(done, WAIT_MS);
      waiting.add(done); req.socket.on("close", done);
    });
    if (!res.destroyed) end(200, answer());
  };
  const safe = (req, res) => { handle(req, res).catch((e) => { console.error(new Date().toISOString(), e.message); if (!res.headersSent) { res.writeHead(500); } res.end(); }); };
  const files = () => ({ cert: readFileSync(cert), key: readFileSync(key) });
  const server = cert ? secure({ ...files(), minVersion: "TLSv1.2" }, safe) : plain(safe);
  // A renewed certificate is used without a restart.
  if (cert) watchFile(cert, { interval: 60_000, persistent: false }, () => { try { server.setSecureContext(files()); console.log("New certificate in use"); } catch (e) { console.error("New certificate not used:", e.message); } });
  const hourly = setInterval(() => { try { log.tidy(Date.now()); } catch (e) { console.error(e.message); } }, 3600_000); hourly.unref();
  return new Promise((ok, no) => {
    server.once("error", no);
    server.listen(port, host, () => ok({ port: server.address().port, log, stop: () => new Promise((r) => { clearInterval(hourly); if (cert) unwatchFile(cert); wake(); server.close(() => { closeSync(log.fd); r(); }); server.closeAllConnections(); }) }));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const e = process.env, need = (k) => { if (!e[k]) { console.error(`${k} is not set. See README.md.`); process.exit(1); } return e[k]; };
  startRelay({ secret: need("RELAY_SECRET"), origin: need("RELAY_ORIGIN"), cert: need("RELAY_CERT"), key: need("RELAY_KEY"), dir: e.STATE_DIRECTORY || e.RELAY_DATA || "./data", port: Number(e.RELAY_PORT) || 8443 })
    .then((r) => { console.log(`DELVE relay is ready on port ${r.port}`); for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => void r.stop().then(() => process.exit(0))); })
    .catch((x) => { console.error(x.message); process.exit(1); });
}
