// Boots the REAL app (`next dev` by default, `next start` with TEST_TARGET=start) on a random port with a temp DATA_DIR.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const WEB = path.resolve(import.meta.dirname, "..");
const MODE = process.env.TEST_TARGET === "start" ? "start" : "dev";
export const PROVISION_KEY = "test-provision-key";
export const ADMIN_KEY = "test-admin-key";
const SFX = process.env.TEST_DIST_SUFFIX ?? "";   // lets two dev-mode test runs coexist

const freePort = () => new Promise<number>((res, rej) => {
  const s = createServer();
  s.listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => res(p)); });
  s.on("error", rej);
});

export interface Server { base: string; port: number; dataDir: string; mode: string; stop(): Promise<void>; restart(): Promise<void> }

export async function startServer(name: string, env: Record<string, string> = {}, dataDir?: string): Promise<Server> {
  const dir = dataDir ?? mkdtempSync(path.join(tmpdir(), `delve-${name}-`));
  const dist = MODE === "start" ? ".next-test" : `.next-test-${name}${SFX}`;
  let child: ChildProcess | undefined, log = "";
  const srv: Server = {
    base: "", port: 0, dataDir: dir, mode: MODE,
    async stop() {
      const c = child; child = undefined;
      if (!c || c.exitCode !== null) return;
      const exited = new Promise<void>((r) => c.once("exit", () => r()));
      try { process.kill(-c.pid!, "SIGTERM"); } catch { /* gone */ }
      const t = setTimeout(() => { try { process.kill(-c.pid!, "SIGKILL"); } catch { /* gone */ } }, 5000);
      await exited; clearTimeout(t);
    },
    async restart() { await srv.stop(); await boot(); },
  };
  async function boot() {
    srv.port = await freePort(); srv.base = `http://127.0.0.1:${srv.port}`;
    child = spawn(process.execPath, [path.join(WEB, "node_modules/next/dist/bin/next"), MODE, "-p", String(srv.port), "-H", "127.0.0.1"], {
      cwd: WEB, detached: true, stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NEXT_DIST_DIR: dist, DATA_DIR: dir, PROVISION_KEY, ADMIN_KEY, NEXT_TELEMETRY_DISABLED: "1", EXPOSE_DEBUG: "1", ...env },
    });
    child.stdout!.on("data", (d) => { log += d; }); child.stderr!.on("data", (d) => { log += d; });
    const deadline = Date.now() + 180_000;
    for (;;) {
      try { if ((await fetch(`${srv.base}/api/v1/health`)).ok) return; } catch { /* not up yet */ }
      if (child.exitCode !== null) throw new Error(`server exited early:\n${log}`);
      if (Date.now() > deadline) throw new Error(`server did not start:\n${log}`);
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  const stop = srv.stop;
  srv.stop = async () => { await stop(); };
  await boot();
  return srv;
}

export async function cleanup(srv: Server) {
  await srv.stop();
  rmSync(srv.dataDir, { recursive: true, force: true });
  if (MODE === "dev") for (const n of ["a", "b", "assistant"]) rmSync(path.join(WEB, `.next-test-${n}${SFX}`), { recursive: true, force: true });
}

// ---------- tiny API client ----------
// Each call gets its own fake client IP so per-IP login limiting (TRUST_PROXY=1) never couples unrelated tests.
const rnd = () => Math.floor(Math.random() * 250) + 1;
export interface Res<T = any> { status: number; body: T; headers: Headers }  // eslint-disable-line @typescript-eslint/no-explicit-any
export function client(srv: Server) {
  const call = async (method: string, p: string, o: { token?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<Res> => {
    const res = await fetch(`${srv.base}/api/v1${p}`, {
      method, headers: { "x-forwarded-for": `10.${rnd()}.${rnd()}.${rnd()}`, ...(o.body !== undefined ? { "content-type": "application/json" } : {}), ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...o.headers },
      body: o.body !== undefined ? JSON.stringify(o.body) : undefined,
    });
    const text = await res.text();
    if (/pinHash|tokenHash|scrypt\$/.test(text)) throw new Error(`secret material leaked by ${method} ${p}: ${text.slice(0, 200)}`);
    let body: unknown = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    return { status: res.status, body, headers: res.headers };
  };
  return {
    call,
    get: (p: string, token?: string, headers?: Record<string, string>) => call("GET", p, { token, headers }),
    post: (p: string, token: string | undefined, body?: unknown, headers?: Record<string, string>) => call("POST", p, { token, body: body ?? {}, headers }),
    put: (p: string, token: string, body: unknown) => call("PUT", p, { token, body }),
    patch: (p: string, token: string, body: unknown) => call("PATCH", p, { token, body }),
    del: (p: string, token: string) => call("DELETE", p, { token }),
    async login(businessCode: string, username: string, pin: string, headers?: Record<string, string>) { return call("POST", "/auth/login", { body: { businessCode, username, pin }, headers }); },
  };
}
export type Api = ReturnType<typeof client>;

// ---------- SSE reader ----------
export interface Sse { done: boolean; events: { id: string; event: string; data: any }[]; comments: string[]; status: number; close(): void; waitFor(pred: (e: Sse["events"][number]) => boolean, ms?: number): Promise<Sse["events"][number]> } // eslint-disable-line @typescript-eslint/no-explicit-any
export async function openSse(srv: Server, p: string, token: string, headers: Record<string, string> = {}): Promise<Sse> {
  const ac = new AbortController();
  const res = await fetch(`${srv.base}/api/v1${p}`, { headers: { authorization: `Bearer ${token}`, accept: "text/event-stream", ...headers }, signal: ac.signal });
  const sse: Sse = { done: false, events: [], comments: [], status: res.status, close: () => ac.abort(),
    waitFor: async (pred, ms = 5000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) { const e = sse.events.find(pred); if (e) return e; await new Promise((r) => setTimeout(r, 10)); }
      throw new Error(`SSE event not received within ${ms}ms; got ${JSON.stringify(sse.events.map((e) => e.id))}`);
    } };
  if (!res.ok || !res.body) return sse;
  (async () => {
    const dec = new TextDecoder(); let buf = "";
    try {
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        buf += dec.decode(chunk, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const block = buf.slice(0, i); buf = buf.slice(i + 2);
          const ev = { id: "", event: "message", data: "" as unknown };
          let data = "";
          for (const line of block.split("\n")) {
            if (line.startsWith(":")) sse.comments.push(line);
            else if (line.startsWith("id: ")) ev.id = line.slice(4);
            else if (line.startsWith("event: ")) ev.event = line.slice(7);
            else if (line.startsWith("data: ")) data += line.slice(6);
          }
          if (data) { ev.data = JSON.parse(data); sse.events.push(ev as Sse["events"][number]); }
        }
      }
    } catch { /* aborted */ }
    sse.done = true;
  })();
  return sse;
}
