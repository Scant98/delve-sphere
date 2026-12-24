// Renders the phone version of the home page house: npm run capture-tour [-- preview]. Needs Chrome (CHROME=path).
// Phones play these pictures instead of running the 3D, which used more memory than they allow a page.
// Writes public/delve/tour/phone: 0-6.webp (each room, sharp), walk-0..5.bin (the frames between rooms) and src/app/(delve)/phone-labels.json.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import sharp from "sharp";

const root = join(import.meta.dirname, ".."), preview = process.argv[2] === "preview", out = preview ? process.argv[3] : join(root, "public/delve/tour/phone");
const STEPS = 28, ROOMS = 7, WIDTH = 540, HEIGHT = 1000;
// Chapters rest, so frames follow the same easing as house-tour.tsx: even steps of scrolling, not of distance.
const ease = (f) => f * f * (3 - 2 * f), times = [];
for (let i = 0; i < ROOMS; i++) times.push({ t: i, still: i });
if (!preview) for (let i = 0; i < ROOMS - 1; i++) for (let k = 1; k <= STEPS; k++) times.push({ t: i + ease(k / (STEPS + 1)), walk: i, k: k - 1 });
else for (let i = 0; i < ROOMS - 1; i++) for (const f of [0.25, 0.5, 0.75]) times.push({ t: i + f, still: i + f });

const page = `<!doctype html><style>body{margin:0}canvas{width:${WIDTH}px;height:${HEIGHT}px;display:block}</style><canvas></canvas>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>
<script type="module">
import { createHouse, loadKit } from "/scene.js";
const send = (path, body) => fetch(path, { method: "POST", body });
try {
  const canvas = document.querySelector("canvas"), house = createHouse(canvas, await loadKit(), () => {}, undefined, 2);
  house.pose(0); await new Promise((r) => setTimeout(r, 2500));
  for (const [i, { t }] of ${JSON.stringify(times)}.entries()) {
    const labels = house.pose(t);
    const picture = await new Promise((r) => { canvas.toBlob(r, "image/webp", 0.98); });
    await send("/frame/" + i, picture); if (Number.isInteger(t)) await send("/labels/" + t, JSON.stringify(labels));
  }
  await send("/done", "");
} catch (e) { await send("/done", String(e.stack || e)); }
</script>`;
const TYPES = { ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".gz": "application/octet-stream" };
const frames = [], labels = []; let finish; const done = new Promise((r) => { finish = r; });
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (req.method === "POST") {
    const body = Buffer.concat(await req.toArray()); res.end();
    if (path.startsWith("/frame/")) frames[+path.slice(7)] = body; else if (path.startsWith("/labels/")) labels[+path.slice(8)] = JSON.parse(body); else finish(body.toString());
    return;
  }
  try {
    const body = path === "/" ? page : path === "/scene.js" ? stripTypeScriptTypes(readFileSync(join(root, "src/app/(delve)/house-scene.ts"), "utf8"))
      : readFileSync(join(root, path.startsWith("/three/") ? "node_modules" : "public", normalize(path)));
    res.writeHead(200, { "Content-Type": path === "/" ? "text/html" : TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1", () => {});
await new Promise((r) => server.once("listening", r));
const profile = mkdtempSync(join(tmpdir(), "delve-tour-"));
const chrome = spawn(process.env.CHROME || "google-chrome", ["--headless=new", "--no-first-run", "--enable-gpu", "--use-angle=gl-egl", "--ignore-gpu-blocklist", "--window-size=600,1100", `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/`], { stdio: "ignore" });
chrome.once("error", (e) => finish(String(e)));
const timer = setTimeout(() => finish("Timed out"), 280000);
const problem = await done; clearTimeout(timer);
const closed = new Promise((r) => { if (chrome.exitCode !== null || !chrome.pid) r(); else chrome.once("exit", r); }); chrome.kill(); await closed; server.close(); server.closeAllConnections();
rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
if (problem) { console.error(problem); process.exit(1); }

mkdirSync(out, { recursive: true });
await Promise.all(times.map(async (m, i) => { if (m.still !== undefined) writeFileSync(join(out, `${m.still}.webp`), await sharp(frames[i]).webp({ quality: 74, effort: 5 }).toBuffer()); }));
if (!preview) {
  // One file for each walk: how many frames, the size of each (32-bit, little endian), then the pictures.
  for (let i = 0; i < ROOMS - 1; i++) {
    // Leaves and grass make large files, so the two walks outdoors are pressed harder. They are only seen moving.
    const pictures = await Promise.all(times.flatMap((m, n) => (m.walk === i ? [sharp(frames[n]).resize(i % 5 ? 648 : 594).webp({ quality: i % 5 ? 56 : 36, effort: 6 }).toBuffer()] : [])));
    const head = Buffer.alloc(4 + pictures.length * 4); head.writeUInt32LE(pictures.length); pictures.forEach((p, k) => head.writeUInt32LE(p.length, 4 + k * 4));
    writeFileSync(join(out, `walk-${i}.bin`), Buffer.concat([head, ...pictures]));
  }
  const near = labels.flatMap((all, i) => all.filter((l) => l.chapter === i && l.shown > 0).map(({ chapter, text, below, x, y }) => ({ chapter, text, below, x: +x.toFixed(4), y: +y.toFixed(4) })));
  writeFileSync(join(root, "src/app/(delve)/phone-labels.json"), JSON.stringify(near, null, 1) + "\n");
}
console.log("Rendered", times.length, "pictures to", out);
