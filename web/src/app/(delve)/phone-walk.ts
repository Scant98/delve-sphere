// The restaurant on phones: a walk rendered beforehand (scripts/capture-tour.mjs) and drawn as the page scrolls.
// Running the 3D there used more memory than a phone allows one page, which closed the tab.
// The walk is a film that scrolling moves back and forth. Browsers that cannot decode it frame by frame get fewer frames, as pictures.

export interface Walk { /** Settles when the first stretch has arrived, or cannot. */ ready: Promise<void>; goTo(x: number, jump?: boolean): void; start(): void; stop(): void; dispose(): void }
type Frame = HTMLCanvasElement | ImageBitmap;
/** Decodes frames near the one asked for. `want` asks, `nearest` gives the closest frame that is ready. */
interface Source { file: string; want(walk: number, k: number, pieces: Blob[] | Uint8Array[], forward: boolean): void; nearest(walk: number, k: number): { k: number; frame: Frame } | null; clear(): void; close(): void }
const closest = (map: Map<string, Frame>, walk: number, k: number, reach: number) => {
  let best: { k: number; frame: Frame } | null = null;
  for (const [key, frame] of map) { const [i, n] = key.split("/").map(Number); if (i === walk && Math.abs(n - k) <= reach && (!best || Math.abs(n - k) < Math.abs(best.k - k))) best = { k: n, frame }; }
  return best;
};

/** The film. Decoded in groups that each start with a whole picture. At most about 25 frames are kept, 2.6 MB each. */
const GROUP = 6, SIZE = [594, 1100] as const, CODEC = { codec: "avc1.640020", codedWidth: SIZE[0], codedHeight: SIZE[1], optimizeForLatency: true };
function filmSource(onReady: () => void, onFail: () => void): Source {
  const ready = new Map<string, HTMLCanvasElement>(), spare: HTMLCanvasElement[] = [], have = new Set<string>(), pending = new Set<string>();
  let decoder: VideoDecoder | undefined, turn = 0, faults = 0, worked = false, watch: ReturnType<typeof setTimeout> | undefined, closed = false, before = 0, speed = 0;
  const groupOf = (key: string) => { const [i, k] = key.split("/").map(Number); return `${i}/${Math.floor(k / GROUP)}`; };
  const reset = () => { clearTimeout(watch); turn++; pending.clear(); if (decoder && decoder.state !== "closed") decoder.close(); decoder = undefined; };
  const fault = () => { if (closed) return; reset(); if (!worked || ++faults > 2) { closed = true; onFail(); } else onReady(); };
  const guard = () => { clearTimeout(watch); if (pending.size) watch = setTimeout(fault, worked ? 2500 : 1500); };
  /** Decodes a group, or only the whole picture it starts with. */
  function decode(walk: number, g: number, pieces: Uint8Array[], whole: boolean) {
    const mine = turn, group = `${walk}/${g}`, first = g * GROUP; pending.add(group);
    try {
      if (!decoder) {
        decoder = new VideoDecoder({
          output(picture) {
            const key = `${Math.floor(picture.timestamp / 1000)}/${picture.timestamp % 1000}`;
            if (pending.has(groupOf(key)) && !closed) {
              const c = ready.get(key) ?? spare.pop() ?? document.createElement("canvas"); if (c.width !== SIZE[0]) { c.width = SIZE[0]; c.height = SIZE[1]; }
              const pen = c.getContext("2d", { alpha: false });
              try { if (!pen) throw new Error("No canvas"); pen.drawImage(picture, 0, 0, SIZE[0], SIZE[1]); ready.set(key, c); } catch { picture.close(); fault(); return; }
              guard(); onReady();
            }
            picture.close();   // held frames would stall the phone's decoder
          },
          error: () => { if (mine === turn) fault(); },
        });
        decoder.configure(CODEC);
      }
      for (let k = first; k < (whole ? Math.min(pieces.length, first + GROUP) : first + 1); k++) decoder.decode(new EncodedVideoChunk({ type: k === first ? "key" : "delta", timestamp: walk * 1000 + k, data: pieces[k] }));
      guard();
      decoder.flush().then(() => { if (mine !== turn) return; pending.delete(group); guard(); if (!ready.has(`${walk}/${first}`)) fault(); else { if (whole) have.add(group); faults = 0; worked = true; onReady(); } }, () => { if (mine === turn) fault(); });
    } catch { fault(); }
  }
  return {
    file: "film",
    want(walk, k, pieces, forward) {
      if (closed) return;
      const at = walk * 1000 + k, moved = Math.abs(at - before); before = at; speed = moved > 500 ? speed : speed * 0.5 + moved * 0.5;
      const g = Math.floor(k / GROUP), last = Math.ceil(pieces.length / GROUP) - 1, way = forward ? 1 : -1, fast = speed > GROUP / 2;
      const keep = (group: string) => { const [i, n] = group.split("/").map(Number); return i === walk && (fast ? Math.abs(n - g) < 5 : Math.abs(n - g) < 2); };
      for (const key of [...ready.keys()]) { const group = groupOf(key); if (!keep(group) && !pending.has(group)) { spare.push(ready.get(key)!); ready.delete(key); have.delete(group); } }
      while (spare.length > GROUP) { const c = spare.pop()!; c.width = c.height = 0; }
      if (fast) {
        // Too quick to see every frame: decode single pictures a little ahead of where the page is now.
        const n = Math.max(0, Math.min(last, Math.floor((k + way * speed * 2) / GROUP)));
        for (const one of [n, n + way]) if (one >= 0 && one <= last && pending.size < 4 && !pending.has(`${walk}/${one}`) && !ready.has(`${walk}/${one * GROUP}`)) decode(walk, one, pieces as Uint8Array[], false);
      } else for (const one of [g, g + way, g - way]) if (one >= 0 && one <= last && pending.size < 2 && !pending.has(`${walk}/${one}`) && !have.has(`${walk}/${one}`)) decode(walk, one, pieces as Uint8Array[], true);
    },
    nearest: (walk, k) => closest(ready, walk, k, GROUP * 3),
    clear() { reset(); for (const c of [...ready.values(), ...spare]) c.width = c.height = 0; ready.clear(); have.clear(); spare.length = 0; speed = 0; },
    close() { this.clear(); closed = true; },
  };
}
async function canPlayFilm() {
  try { return "VideoDecoder" in window && !!(await VideoDecoder.isConfigSupported(CODEC)).supported; } catch { return false; }
}

/** Pictures, about 3 MB each once decoded. */
const KEEP = 5;
function pictureSource(onReady: () => void): Source {
  const ready = new Map<string, ImageBitmap>(), busy = new Set<string>(); let round = 0;
  async function decode(key: string, blob: Blob) {
    const mine = round; busy.add(key);
    try { const picture = await createImageBitmap(blob); if (mine !== round) picture.close(); else { ready.set(key, picture); onReady(); } } catch { /* the picture before it stays */ } finally { busy.delete(key); if (mine !== round) onReady(); }
  }
  return {
    file: "walk",
    want(walk, k, pieces) {
      for (const [key, picture] of ready) { const [i, n] = key.split("/").map(Number); if (i !== walk || Math.abs(n - k) > KEEP) { picture.close(); ready.delete(key); } }
      for (let d = 0; d < KEEP; d++) for (const n of d ? [k + d, k - d] : [k]) { const key = `${walk}/${n}`; if (pieces[n] && busy.size < KEEP && !ready.has(key) && !busy.has(key)) void decode(key, pieces[n] as Blob); }
    },
    nearest: (walk, k) => closest(ready, walk, k, KEEP),
    clear() { round++; for (const p of ready.values()) p.close(); ready.clear(); },
    close() { this.clear(); },
  };
}

/** `x` is the scroll position in chapters. `onMove` tells which room is in view, and whether frames are drawn or the room's sharp still should show. */
export async function createWalk(canvas: HTMLCanvasElement, rooms: number, onMove: (moving: boolean, room: number) => void): Promise<Walk> {
  const context = canvas.getContext("2d", { alpha: false }); if (!context) throw new Error("No canvas");
  const pen = context;
  let packs: (Blob[] | Uint8Array[] | "loading" | undefined)[] = [], failed: { times: number; again: number }[] = [];
  let target = 0, now = 0, last = 0, running = 0, awake = false, gone = false, drawn = "", moving = false, room = 0, forward = true;
  let source: Source = await canPlayFilm() ? filmSource(wake, switchToPictures) : pictureSource(wake);
  function switchToPictures() { if (gone || source.file !== "film") return; source.close(); source = pictureSource(wake); packs = []; failed = []; drawn = ""; request(); wake(); }

  let settle = () => {}; const ready = new Promise<void>((r) => { settle = r; });
  async function load(i: number) {
    if (i < 0 || i >= rooms - 1 || packs[i] || performance.now() < (failed[i]?.again ?? 0)) return;
    const mine = packs, film = source.file === "film"; mine[i] = "loading";
    try {
      const answer = await fetch(`/delve/tour/phone/${source.file}-${i}.bin`); if (!answer.ok) { if (film && mine === packs) switchToPictures(); throw new Error(String(answer.status)); }
      const file = await answer.arrayBuffer(), head = new DataView(file), count = head.getUint32(0, true); let at = 4 + count * 4;
      const pieces = Array.from({ length: count }, (_, k) => { const size = head.getUint32(4 + k * 4, true); at += size; return new Uint8Array(file, at - size, size); });
      mine[i] = film ? pieces : pieces.map((p) => new Blob([p], { type: "image/webp" })); if (mine === packs) { wake(); settle(); }
    } catch {
      mine[i] = undefined; if (mine !== packs || gone) return;
      settle();
      const times = (failed[i]?.times ?? 0) + 1, wait = Math.min(60, 2 ** times) * 1000; failed[i] = { times, again: performance.now() + wait - 50 }; setTimeout(() => { if (awake) request(); }, wait);
    }   // the stills fade from room to room instead
  }
  function request() { const i = Math.floor(target); void load(i); if (target - i > 0.4) void load(i + 1); if (target - i < 0.2) void load(i - 1); }
  /** Where the scroll position falls: `moving` is false while a room rests, and `k` is then the nearest end of a walk. */
  function place(x: number) {
    const i = Math.min(rooms - 2, Math.floor(x)), f = (x - i - 0.2) / 0.6, pieces = packs[i];
    return Array.isArray(pieces) ? { i, k: Math.max(0, Math.min(pieces.length - 1, Math.floor(f * pieces.length))), pieces, moving: f > 0 && f < 1 } : null;
  }
  function show(on: boolean) { const at = Math.round(now); if (on !== moving || at !== room) { if (!on) drawn = ""; moving = on; room = at; onMove(on, at); } }
  function step(time: number) {
    running = 0; const dt = Math.min(100, time - last); last = time;
    if (Math.abs(target - now) > 1) now = target - Math.sign(target - now);   // a long jump does not run through every room
    if (target !== now) forward = target > now;
    now += (target - now) * (1 - Math.exp(-dt / 110)); if (Math.abs(target - now) < 0.0005) now = target;
    const at = place(now);
    if (at) source.want(at.i, at.k, at.pieces, forward);   // also while resting, so the next walk starts at once
    if (!at?.moving) show(false);
    else {
      const best = source.nearest(at.i, at.k);
      const key = best ? `${at.i}/${best.k}` : "";
      if (best && key !== drawn) { if (canvas.width !== best.frame.width) { canvas.width = best.frame.width; canvas.height = best.frame.height; } pen.drawImage(best.frame, 0, 0); }
      drawn = key; show(!!best);
    }
    if (now !== target) wake();
  }
  function wake() { if (awake && !gone && !running) { if (now === target) last = performance.now() - 16; running = requestAnimationFrame(step); } }
  const walk: Walk = {
    ready,
    goTo(x, jump) { target = Math.min(rooms - 1, Math.max(0, x)); if (jump) now = target; request(); wake(); },
    start() { awake = true; wake(); },
    stop() { awake = false; cancelAnimationFrame(running); running = 0; show(false); source.clear(); },
    dispose() { gone = true; walk.stop(); source.close(); packs = []; canvas.width = canvas.height = 1; },
  };
  return walk;
}
