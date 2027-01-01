// Lets /pos open without internet. It keeps the last two good pages with everything they need, and never touches /api: sales are the page's job.
const KEEP = "delve-pos-1", PAGE = "/pos", LIST = "/pos?files";
const EXTRA = ["/delve-mark.png", "/pos.webmanifest", "/pos/icon-192.png"];

/** Saves a page only after all its files are saved, so a half-downloaded version never opens. The version before it stays, because a window may still be running it. */
async function save(res) {
  const cache = await caches.open(KEEP), html = await res.clone().text();
  const files = new Set([...html.matchAll(/\/_next\/static\/[^"'\\\s)<>]+/g)].map((m) => m[0]));
  const get = async (url) => {
    const old = await cache.match(url);
    if (old) return old;
    const r = await fetch(url);
    if (!r.ok) throw new Error(url);
    await cache.put(url, r.clone());
    return r;
  };
  const got = await Promise.all([...files].map(async (f) => [f, await get(f)]));
  // These keep their name when they change, so the newest is taken; without a connection the saved one does.
  await Promise.all(EXTRA.map(async (url) => { const r = await fetch(url, { cache: "no-cache" }).catch(() => null); if (r?.ok) await cache.put(url, r); else await get(url); }));
  for (const [f, r] of got) if (/\.css/.test(f))
    for (const [, u] of (await r.clone().text()).matchAll(/url\(["']?([^"')]+)["']?\)/g)) { if (u.startsWith("data:")) continue; const url = new URL(u, new URL(f, location.origin)).pathname; files.add(url); await get(url); }
  const had = await (await cache.match(LIST))?.json(), now = [...files].sort(), same = had && had.now.join() === now.join(), before = same ? had.before : (had?.now ?? []);
  await cache.put(PAGE, res);
  if (same) return;
  await cache.put(LIST, new Response(JSON.stringify({ now, before })));
  const wanted = new Set([PAGE, LIST, ...now, ...before, ...EXTRA]);
  for (const k of await cache.keys()) { const u = new URL(k.url); if (!wanted.has(u.pathname + u.search)) await cache.delete(k); }
}
let last = Promise.resolve();
/** One at a time, so two pages never clean up each other's files. */
const inTurn = (res) => { const job = last.then(() => save(res)); last = job.catch(() => {}); return job; };
const good = (r) => r.ok && !r.redirected && (r.headers.get("content-type") ?? "").includes("text/html");

self.addEventListener("install", (e) => e.waitUntil(fetch(PAGE, { cache: "no-store" }).then((r) => { if (!good(r)) throw new Error("page"); return inTurn(r); }).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith("delve-pos-") && k !== KEEP).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") {
    if (url.pathname !== PAGE) return;
    const net = fetch(e.request);
    e.waitUntil(net.then((r) => { if (good(r)) return inTurn(r.clone()); }).catch(() => {}));
    // A weak connection must not keep a till waiting: after 4 seconds the saved page opens.
    e.respondWith((async () => {
      const kept = await (await caches.open(KEEP)).match(PAGE);
      if (!kept) return net;
      return Promise.race([net.then((r) => (r.status >= 500 ? kept : r)).catch(() => kept), new Promise((ok) => setTimeout(() => ok(kept), 4000))]);
    })());
  } else if (url.pathname.startsWith("/_next/static/") || EXTRA.includes(url.pathname)) {
    e.respondWith(caches.open(KEEP).then((c) => c.match(e.request)).then((r) => r ?? fetch(e.request)));
  }
});
