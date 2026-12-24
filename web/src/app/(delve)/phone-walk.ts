// The house on phones: pictures rendered beforehand (scripts/capture-tour.mjs) and drawn as the page scrolls.
// Running the 3D there used more memory than a phone allows one page, which closed the tab. This keeps a few decoded pictures.
const KEEP = 5;   // decoded pictures on each side of the one shown; about 3 MB each

export interface Walk { goTo(x: number, jump?: boolean): void; start(): void; stop(): void; dispose(): void }

/** `x` is the scroll position in chapters. `onMove` tells which room is in view, and whether pictures are drawn or the room's sharp still should show. */
export function createWalk(canvas: HTMLCanvasElement, rooms: number, onMove: (moving: boolean, room: number) => void): Walk {
  const context = canvas.getContext("2d", { alpha: false }); if (!context) throw new Error("No canvas");
  const pen = context;
  const packs: (Blob[] | "loading" | undefined)[] = [], failed: { times: number; again: number }[] = [], ready = new Map<string, ImageBitmap>(), busy = new Set<string>();
  let target = 0, now = 0, last = 0, running = 0, awake = false, gone = false, drawn = "", moving = false, room = 0;

  async function load(i: number) {
    if (i < 0 || i >= rooms - 1 || packs[i] || performance.now() < (failed[i]?.again ?? 0)) return;
    packs[i] = "loading";
    try {
      const answer = await fetch(`/delve/tour/phone/walk-${i}.bin`); if (!answer.ok) throw new Error(String(answer.status));
      const file = await answer.blob(), count = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0, true), sizes = new DataView(await file.slice(4, 4 + count * 4).arrayBuffer());
      let at = 4 + count * 4; packs[i] = Array.from({ length: count }, (_, k) => { const size = sizes.getUint32(k * 4, true); at += size; return file.slice(at - size, at, "image/webp"); });
      wake();
    } catch { const times = (failed[i]?.times ?? 0) + 1; packs[i] = undefined; failed[i] = { times, again: performance.now() + Math.min(60, 2 ** times) * 1000 }; }   // the stills fade from room to room instead
  }
  /** Where the scroll position falls: a room at rest, or a picture on the way to the next one. */
  function place(x: number) {
    const i = Math.min(rooms - 2, Math.floor(x)), f = (x - i - 0.2) / 0.6, pack = packs[i];
    return f <= 0 || f >= 1 || !Array.isArray(pack) ? null : { i, k: Math.min(pack.length - 1, Math.floor(f * pack.length)), pack };
  }
  async function decode(i: number, k: number, blob: Blob) {
    const key = `${i}/${k}`; if (busy.size >= KEEP || ready.has(key) || busy.has(key)) return;
    busy.add(key);
    try { const picture = await createImageBitmap(blob); if (gone || !awake) picture.close(); else { ready.set(key, picture); wake(); } } catch { /* the picture before it stays */ } finally { busy.delete(key); }
  }
  function show(on: boolean) { const at = Math.round(now); if (on !== moving || at !== room) { if (!on) drawn = ""; moving = on; room = at; onMove(on, at); } }
  function clear() { for (const p of ready.values()) p.close(); ready.clear(); }
  function step(time: number) {
    running = 0; const dt = Math.min(100, time - last); last = time;
    now += (target - now) * (1 - Math.exp(-dt / 90)); if (Math.abs(target - now) < 0.001) now = target;
    if (Math.abs(target - now) > 1) now = target - Math.sign(target - now);   // a long jump does not run through every room
    const at = place(now);
    if (!at) { show(false); if (now === target) clear(); }
    else {
      for (const [key, picture] of ready) { const [i, k] = key.split("/").map(Number); if (i !== at.i || Math.abs(k - at.k) > KEEP) { picture.close(); ready.delete(key); } }
      for (let d = 0; d < KEEP; d++) for (const k of d ? [at.k + d, at.k - d] : [at.k]) if (at.pack[k]) void decode(at.i, k, at.pack[k]);
      // The exact picture, or the closest one that is decoded.
      let best = "", gap = KEEP + 1; for (const key of ready.keys()) { const g = Math.abs(Number(key.split("/")[1]) - at.k); if (g < gap) { gap = g; best = key; } }
      if (best && best !== drawn) {
        const picture = ready.get(best)!; if (canvas.width !== picture.width) { canvas.width = picture.width; canvas.height = picture.height; }
        pen.drawImage(picture, 0, 0); drawn = best;
      }
      show(best !== "");
    }
    if (now !== target) wake();
  }
  function wake() { if (awake && !running) { if (now === target) last = performance.now() - 16; running = requestAnimationFrame(step); } }
  return {
    goTo(x, jump) {
      target = Math.min(rooms - 1, Math.max(0, x)); if (jump) now = target;
      const i = Math.floor(target); void load(i); if (target - i > 0.4) void load(i + 1); if (target - i < 0.2) void load(i - 1);
      wake();
    },
    start() { awake = true; wake(); },
    stop() { awake = false; cancelAnimationFrame(running); running = 0; show(false); clear(); },
    dispose() { gone = true; this.stop(); packs.length = 0; canvas.width = canvas.height = 1; },
  };
}
