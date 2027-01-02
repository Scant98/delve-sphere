// Lets /pos open without internet. It keeps the last two good pages with everything they need, and never touches /api, except dish photographs: sales are the page's job.
const KEEP = "delve-pos-1", PAGE = "/pos", LIST = "/pos?files";
const EXTRA = ["/delve-mark.png", "/delve-wordmark.png", "/pos.webmanifest", "/pos/icon-192.png"];

// Dish photographs (public/menu/small) and the furniture (public/floor) have their own place: a photograph that fails to load must never stop the page from being saved. New picture, same name: raise the number.
const PICS = "delve-dish-1", DISHES = ["cappuccino", "chai-ya-maziwa", "chapati", "chips-kuku", "chipsi-mayai", "espresso", "juisi-ya-embe", "juisi-ya-nanasi", "maji", "mandazi", "mishkaki", "pilau-nyama", "samaki-choma", "samaki-wa-kupaka", "sambusa", "soda", "ugali-nyama-choma", "wali-maharage"].map((n) => `/menu/small/${n}.webp`), FLOOR = ["/floor/floor-oak.webp", "/floor/delve-table-round-2.webp", "/floor/delve-table-square-4.webp", "/floor/delve-table-rectangle-6.webp"], KEPT = [...DISHES, ...FLOOR];
const savePics = async () => { const c = await caches.open(PICS); await Promise.all(KEPT.map(async (u) => { if (!(await c.match(u))) await c.add(u).catch(() => {}); })); };

// A business's own photographs. The address changes with every new one, so a kept copy is never out of date; the oldest make room.
const OWN = "delve-own-dish-1", MOST = 400, isOwn = (u) => /^\/api\/v1\/products\/[^/]+\/picture$/.test(u.pathname) && u.searchParams.has("v") && u.searchParams.get("size") === "small";
async function ownPic(e) {
  const c = await caches.open(OWN), kept = await c.match(e.request.url);
  if (kept) return kept;
  const r = await fetch(e.request);
  if (r.ok && (r.headers.get("content-type") ?? "").startsWith("image/")) { const copy = r.clone(); e.waitUntil(c.put(e.request.url, copy).then(() => c.keys()).then((all) => Promise.all(all.slice(0, Math.max(0, all.length - MOST)).map((k) => c.delete(k)))).catch(() => {})); }
  return r;
}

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
  await Promise.all(EXTRA.map(get));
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
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => (k.startsWith("delve-pos-") && k !== KEEP) || (k.startsWith("delve-dish-") && k !== PICS) || (k.startsWith("delve-own-dish-") && k !== OWN)).map((k) => caches.delete(k)))).then(() => self.clients.claim()).then(savePics)));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method === "GET" && url.origin === location.origin && isOwn(url)) return e.respondWith(ownPic(e));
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
  } else if (KEPT.includes(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(PICS), kept = await c.match(url.pathname);
      if (kept) return kept;
      const r = await fetch(e.request);
      if (r.ok) e.waitUntil(c.put(url.pathname, r.clone()).catch(() => {}));
      return r;
    })());
  } else if (url.pathname.startsWith("/_next/static/") || EXTRA.includes(url.pathname)) {
    e.respondWith(caches.open(KEEP).then((c) => c.match(e.request)).then((r) => r ?? fetch(e.request)));
  }
});
