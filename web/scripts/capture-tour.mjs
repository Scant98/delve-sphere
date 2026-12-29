// Renders the home page restaurant as pictures: npm run capture-tour [-- walk numbers, such as 4 5 | labels | preview folder]. Needs Chrome (CHROME=path) and ffmpeg (FFMPEG=path).
// Phones play these instead of running the 3D, which used more memory than they allow a page.
// Writes public/delve/tour: 0-6.webp (each room, wide) and in phone: 0-6.webp (each room, sharp), film-0..5.bin (the walk between rooms as H.264),
// walk-0..5.bin (fewer frames as pictures, for phones that cannot decode the film) and src/app/(delve)/phone-labels.json.
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";
import sharp from "sharp";

const root = join(import.meta.dirname, ".."), preview = process.argv[2] === "preview", out = preview ? process.argv[3] : join(root, "public/delve/tour/phone");
const only = preview ? [] : process.argv.slice(2).map(Number), wanted = (i) => !only.length || only.includes(i), DETAIL = [3, 4, 5] /* have text to read on their screens, so they are kept larger */;
const STEPS = 28, FILM = 120, BROWSERS = 3, GROUP = 6 /* as in phone-walk.ts */, FILM_SIZE = [594, 1100], ROOMS = 7, WIDTH = 540, HEIGHT = 1000;
// Chapters rest, so frames follow the same easing as restaurant-tour.tsx: even steps of scrolling, not of distance.
const ease = (f) => f * f * (3 - 2 * f), times = [];
for (let i = 0; i < ROOMS; i++) times.push({ t: i, still: i }, { t: i, wide: i });
if (!preview) for (let i = 0; i < ROOMS - 1; i++) if (wanted(i)) for (let k = 1; k <= STEPS; k++) times.push({ t: i + ease(k / (STEPS + 1)), walk: i });
if (!preview) for (let i = 0; i < ROOMS - 1; i++) if (wanted(i)) for (let k = 0; k < FILM; k++) times.push({ t: i + ease((k + 0.5) / FILM), film: i });
if (preview) for (let i = 0; i < ROOMS - 1; i++) for (const f of [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875]) times.push({ t: i + f, still: i + f });

const page = `<!doctype html><style>body{margin:0}canvas{width:${WIDTH}px;height:${HEIGHT}px;display:block}</style><canvas></canvas>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/","/restaurant-props":"/restaurant-props.js","/restaurant-trees":"/restaurant-trees.js"}}</script>
<script type="module">
import { createRestaurant, loadKit } from "/scene.js";
const send = (path, body) => fetch(path, { method: "POST", body });
try {
  const canvas = document.querySelector("canvas"), scene = createRestaurant(canvas, await loadKit(), () => {}, undefined, 2);
  scene.pose(0); await new Promise((r) => setTimeout(r, 2500));
  const small = Object.assign(document.createElement("canvas"), { width: ${FILM_SIZE[0]}, height: ${FILM_SIZE[1]} }), pen = small.getContext("2d", { willReadFrequently: true, alpha: false });
  pen.imageSmoothingQuality = "high"; let sent;
  const part = Number(location.search.slice(1));
  for (const [i, { t, film, still, wide }] of ${JSON.stringify(times)}.entries()) {
    if ((film ?? 0) % ${BROWSERS} !== part) continue;
    canvas.style.cssText = wide === undefined ? "" : "width:1600px;height:1000px";
    const labels = scene.pose(t, still !== undefined ? 3 : 2);
    if (film !== undefined) { pen.drawImage(canvas, 0, 0, small.width, small.height); const { data } = pen.getImageData(0, 0, small.width, small.height); await sent; sent = send("/frame/" + i, data); continue; }
    const picture = await new Promise((r) => { canvas.toBlob(r, "image/webp", 0.98); });
    await send("/frame/" + i, picture); if (Number.isInteger(still)) await send("/labels/" + t, JSON.stringify(labels));
  }
  await sent; await send("/done", "");
} catch (e) { await send("/done", String(e.stack || e)); }
</script>`;
const TYPES = { ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".gz": "application/octet-stream" };
const frames = [], labels = [], encoders = []; let finish, parts = 0;
/** One film for each walk. A group starts with a whole picture, so any place is at most a group away; no frame waits for a later one. */
function encoder(i) {
  if (encoders[i]) return encoders[i];
  const child = spawn(process.env.FFMPEG || "ffmpeg", ["-v", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", FILM_SIZE.join("x"), "-r", "60", "-i", "-", "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-preset", "veryslow", "-profile:v", "high", "-level", "3.2", "-crf", i % 5 ? "25" : "29", "-g", GROUP, "-keyint_min", GROUP, "-sc_threshold", "0", "-bf", "0", "-refs", "2",
    "-x264-params", "repeat-headers=1:open-gop=0:aud=1", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", "-f", "h264", "-"].map(String), { stdio: ["pipe", "pipe", "inherit"] });
  child.on("error", (e) => finish("ffmpeg: " + e.message)); child.stdin.on("error", () => {});
  return encoders[i] = { stdin: child.stdin, film: child.stdout.toArray().then((parts) => Buffer.concat(parts)) };
}
/** Splits the stream where each frame begins: every one starts with an access unit delimiter (00 00 00 01 09). */
function split(film) { const mark = Buffer.from([0, 0, 0, 1, 9]), at = []; for (let p = film.indexOf(mark); p >= 0; p = film.indexOf(mark, p + 5)) at.push(p); return at.map((p, k) => film.subarray(p, at[k + 1])); }
/** How many pieces, the size of each (32-bit, little endian), then the pieces. */
function pack(name, pieces) { const head = Buffer.alloc(4 + pieces.length * 4); head.writeUInt32LE(pieces.length); pieces.forEach((p, k) => head.writeUInt32LE(p.length, 4 + k * 4)); writeFileSync(join(out, name), Buffer.concat([head, ...pieces])); }
 const done = new Promise((r) => { finish = r; });
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (req.method === "POST") {
    const body = Buffer.concat(await req.toArray()), n = +path.slice(7), film = path.startsWith("/frame/") ? times[n].film : undefined;
    // Film frames go straight to the encoder: all of them would not fit in memory.
    if (film !== undefined) { const { stdin } = encoder(film); if (!stdin.write(body)) await new Promise((r) => stdin.once("drain", r)); }
    res.end(); if (film !== undefined) return;
    if (path.startsWith("/frame/")) frames[n] = body; else if (path.startsWith("/labels/")) labels[+path.slice(8)] = JSON.parse(body); else if (body.length || ++parts === (preview ? 1 : BROWSERS)) finish(body.toString());
    return;
  }
  try {
    const body = path === "/" ? page : /^\/(scene|restaurant-(props|trees))\.js$/.test(path) ? stripTypeScriptTypes(readFileSync(join(root, "src/app/(delve)", path === "/scene.js" ? "restaurant-scene.ts" : path.slice(1).replace(".js", ".ts")), "utf8"))
      : readFileSync(join(root, path.startsWith("/three/") ? "node_modules" : "public", normalize(path)));
    res.writeHead(200, { "Content-Type": path === "/" ? "text/html" : TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1", () => {});
await new Promise((r) => server.once("listening", r));
const browsers = Array.from({ length: preview ? 1 : BROWSERS }, (_, part) => {
  const profile = mkdtempSync(join(tmpdir(), "delve-tour-")), chrome = spawn(process.env.CHROME || "google-chrome", ["--headless=new", "--no-first-run", "--enable-gpu", "--use-angle=gl-egl", "--ignore-gpu-blocklist", "--window-size=600,1100", `--user-data-dir=${profile}`, `http://127.0.0.1:${server.address().port}/?${part}`], { stdio: "ignore" });
  chrome.once("error", (e) => finish(String(e))); return { profile, chrome };
});
const timer = setTimeout(() => finish("Timed out"), 280000);
const problem = await done; clearTimeout(timer);
await Promise.all(browsers.map(async ({ chrome, profile }) => {
  const closed = new Promise((r) => { if (chrome.exitCode !== null || !chrome.pid) r(); else chrome.once("exit", r); }); chrome.kill(); await closed;
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}));
server.close(); server.closeAllConnections();
if (problem) { console.error(problem); process.exit(1); }

mkdirSync(out, { recursive: true });
await Promise.all(times.map(async (m, i) => {
  const room = m.still ?? m.wide; if (room === undefined || (only.length && !only.some((w) => room === w || room === w + 1))) return;
  const detail = DETAIL.includes(room), width = m.wide === undefined ? (detail ? 1620 : 1080) : detail ? 2400 : 1600;
  writeFileSync(join(out, m.wide === undefined || preview ? "" : "..", `${preview && m.wide !== undefined ? "wide-" : ""}${room}.webp`), await sharp(frames[i]).resize(width).webp({ quality: detail ? 86 : 74, effort: 5, smartSubsample: detail }).toBuffer());
}));
if (!preview) {
  for (let i = 0; i < ROOMS - 1; i++) {
    if (!wanted(i)) continue;
    // Leaves and grass make large files, so the two walks outdoors are pressed harder. They are only seen moving.
    const pictures = await Promise.all(times.flatMap((m, n) => (m.walk === i ? [sharp(frames[n]).resize(i % 5 ? 648 : 594).webp({ quality: i % 5 ? 56 : 36, effort: 6 }).toBuffer()] : [])));
    pack(`walk-${i}.bin`, pictures);
    encoders[i].stdin.end(); const film = split(await encoders[i].film); if (film.length !== FILM) throw new Error(`Film ${i} has ${film.length} frames`);
    pack(`film-${i}.bin`, film);
  }
  const near = labels.flatMap((all, i) => all.filter((l) => l.chapter === i && l.shown > 0).map(({ chapter, text, below, x, y }) => ({ chapter, text, below, x: +x.toFixed(4), y: +y.toFixed(4) })));
  writeFileSync(join(root, "src/app/(delve)/phone-labels.json"), JSON.stringify(near, null, 1) + "\n");
}
console.log("Rendered", times.length, "pictures to", out);
