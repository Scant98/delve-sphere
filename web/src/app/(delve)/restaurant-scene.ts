// The 3D restaurant on the home page. Building, light and camera are here; kitchen and bar equipment is in restaurant-props.ts.
// Metres. x: right, y: up, z: towards the street. Building: x -8..8, z -6.5..5.5. `t` is the chapter position (0..6).
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GroundedSkybox } from "three/addons/objects/GroundedSkybox.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as props from "./restaurant-props";
import { plantTrees } from "./restaurant-trees";

export interface TourLabel { chapter: number; at: [number, number, number]; text: string; below?: boolean }
export const LABELS: TourLabel[] = [
  { chapter: 1, at: [1.25, 2.42, 6.0], text: "Dome camera" }, { chapter: 1, at: [0.42, 1.12, 5.62], text: "Smart lock" },
  { chapter: 2, at: [3.6, 2.86, 2.4], text: "Ceiling access point", below: true }, { chapter: 2, at: [2.36, 1.3, 3.85], text: "Waiter app" },
  { chapter: 3, at: [2.62, 1.68, -0.5], text: "DELVE POS" }, { chapter: 3, at: [2.02, 1.42, -0.42], text: "Receipt printer" }, { chapter: 3, at: [1.8, 2.02, -0.3], text: "Smart bulbs" },
  { chapter: 4, at: [1.27, 2.43, -3.34], text: "Kitchen board" },
  { chapter: 5, at: [-7.2, 1.3, -5.78], text: "PoE switch" }, { chapter: 5, at: [-6.98, 0.98, -5.78], text: "Recorder" }, { chapter: 5, at: [-5.95, 1.62, -6.1], text: "Front door" }, { chapter: 5, at: [-4.75, 1.62, -6.1], text: "Back office" },
  { chapter: 6, at: [1.25, 2.4, 5.9], text: "Security" }, { chapter: 6, at: [3.6, 2.9, 2.4], text: "Wi-Fi" }, { chapter: 6, at: [2.6, 1.6, -0.5], text: "Point of sale" }, { chapter: 6, at: [1.25, 2.1, -3.4], text: "Kitchen" }, { chapter: 6, at: [-7.2, 1.8, -6.1], text: "Network" }, { chapter: 6, at: [-4.8, 1.6, -6], text: "Back office" },
];

type V3 = [number, number, number];
/** [t, position, look-at, keepDistance]. The last one marks views of the whole building, which step back on narrow screens. */
const SHOTS: [number, V3, V3, boolean?][] = [
  [0, [15.2, 8.6, 21.8], [3.4, 0.9, 1.6], true],
  [0.55, [5.4, 3.9, 15.4], [0.6, 1.7, 5.5]],
  [1, [2.9, 1.7, 10.6], [0.6, 1.75, 5.5]],
  [1.35, [0.25, 1.65, 7.9], [0.05, 1.6, 4.5]],
  [1.6, [0.02, 1.66, 5.9], [0.9, 1.52, 2.4]],
  [2, [0.05, 1.7, 4.75], [4.1, 1.46, 1.7]],
  [2.5, [1.15, 1.66, 2], [3.2, 1.4, -0.7]],
  [3, [4.15, 1.58, 0.95], [2.35, 1.36, -0.75]],
  [3.3, [4.55, 1.62, -0.7], [4.3, 1.55, -3.4]],
  [3.62, [4.55, 1.62, -2.75], [2.6, 1.52, -4.6]],
  [4, [5.05, 1.64, -4.3], [-0.4, 1.46, -4.18]],
  [4.35, [0.9, 1.62, -4.35], [-3, 1.5, -4.45]],
  [4.65, [-1.95, 1.62, -4.3], [-6, 1.35, -5]],
  [5, [-5.5, 1.52, -2.4], [-5.88, 1.2, -6.2]],
  [5.22, [-4.5, 3.6, -3], [-5.7, 1, -5.6]],
  [5.52, [-6.4, 8.4, 4], [-3.4, 0.6, -1.6]],
  [6, [-12.6, 18.5, 19], [0.3, 0, -0.5], true],
];

/** Phones: [t, lens in degrees, shift right, shift down (share of the height), steps back in metres]. A close view that matches the first picture, with the room above the text card. */
const PHONE: [number, number, number, number, number][] = [[0, 44, -0.12, 0, 1.5], [0.55, 46, -0.04, 0.1, 0], [1, 52, -0.03, 0.17, 1.1], [1.5, 54, 0, 0.2, 0], [2, 60, 0.13, 0.2, 0], [2.5, 54, 0, 0.2, 0], [3, 52, 0, 0.2, 0.1], [3.62, 58, 0, 0.2, 0], [4, 60, -0.17, 0.2, 0.35], [4.35, 58, 0, 0.2, 0], [4.82, 61, -0.12, 0.2, 0], [5, 64, 0, 0.2, 1.25], [5.35, 58, 0, 0.2, 0], [6, 54, -0.05, 0.17, 1.8]];

/** Monotone cubic through the points: never swings past them, so the camera stays inside doorways. */
function curve(ts: number[], ys: number[]) {
  const n = ts.length, d = ts.slice(1).map((t, i) => (ys[i + 1] - ys[i]) / (t - ts[i]));
  const m = ys.map((_, i) => (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])));
  return (t: number) => {
    let i = 0; while (i < n - 2 && t > ts[i + 1]) i++;
    const h = ts[i + 1] - ts[i], s = Math.min(1, Math.max(0, (t - ts[i]) / h)), s2 = s * s, s3 = s2 * s;
    return ys[i] * (2 * s3 - 3 * s2 + 1) + m[i] * h * (s3 - 2 * s2 + s) + ys[i + 1] * (3 * s2 - 2 * s3) + m[i + 1] * h * (s3 - s2);
  };
}
const step = (a: number, b: number, x: number) => { const s = Math.min(1, Math.max(0, (x - a) / (b - a))); return s * s * (3 - 2 * s); };
const near = (t: number, c: number, w = 0.55) => 1 - step(w * 0.6, w, Math.abs(t - c));

const SIGNAL = 0xe9e24a;
/** Its product screens are read, so this room gets one picture at full sharpness while its text is on screen. */
const READ = 3;

/** The model file is stored gzipped, because servers do not compress binary files themselves. */
async function unpack(url: string) {
  const answer = await fetch(url); if (!answer.ok || !answer.body) throw new Error(`${url}: ${answer.status}`);
  return new Response(answer.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
/** The models, surfaces and garden photograph. Sources and licences: public/delve/restaurant/credits.txt. */
/** `onStep` hears how much has arrived, from 0 to 1. */
export async function loadKit(onStep?: (part: number) => void) {
  const at = "/delve/restaurant/", textures = new THREE.TextureLoader();
  const surface = async (name: string, colour = true) => { const tx = await textures.loadAsync(`${at}${name}.webp`); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; if (colour) tx.colorSpace = THREE.SRGBColorSpace; return tx; };
  let here = 0; const count = <T>(jobs: T) => { const list = jobs as Promise<unknown>[]; for (const j of list) j.then(() => onStep?.(++here / list.length), () => {}); return jobs; };
  const [models, garden, floor, oak, deck, pavers, plaster, lawn] = await Promise.all(count([unpack(`${at}kit.glb.gz`).then((data) => new GLTFLoader().parseAsync(data, at)), surface("garden"), surface("laminate_floor_02_diff"), surface("oak_veneer_01_diff"), surface("wood_floor_deck_diff"), surface("concrete_pavers_02_diff"), surface("painted_plaster_wall_nor", false), surface("lawn")] as const));
  return { models: models.scene, garden, floor, oak, deck, pavers, plaster, lawn };
}
export type Kit = Awaited<ReturnType<typeof loadKit>>;

export function createRestaurant(canvas: HTMLCanvasElement, kit: Kit, onFrame: (labels: { x: number; y: number; shown: number; end: boolean }[]) => void, onLost?: () => void, sharpness = Math.min(window.devicePixelRatio || 1, 1.75)) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.NeutralToneMapping;
  // Asking for shader errors makes the browser wait for each one in turn; without it they are built side by side.
  renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 0.05, 140);
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment(), env = pmrem.fromScene(room, 0.04); room.dispose();
  scene.environment = env.texture;
  const day = { sky: new THREE.Color("#ffffff"), sun: new THREE.Color("#fff1dc") }, eve = { sky: new THREE.Color("#33496a"), sun: new THREE.Color("#7fa6c9") };
  // The garden photograph is the sky, the horizon and the light on everything outside.
  kit.garden.mapping = THREE.EquirectangularReflectionMapping; const outdoors = pmrem.fromEquirectangular(kit.garden); kit.garden.mapping = THREE.UVMapping;
  const GROUND = -0.28, sky = day.sky.clone(), backdrop = new GroundedSkybox(kit.garden, 4.5, 50, 96); backdrop.position.y = GROUND + 4.47; backdrop.rotation.y = 0.15 * 2 * Math.PI; scene.add(backdrop);
  const foliage: { m: THREE.MeshStandardMaterial; day: THREE.Color }[] = [];
  const tinted: THREE.MeshBasicMaterial[] = [];
  const outside: { m: THREE.MeshStandardMaterial; power: number }[] = [];
  const openAir = <T extends THREE.MeshStandardMaterial>(m: T, power = 1) => { m.envMap = outdoors.texture; outside.push({ m, power }); return m; };
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy()), loader = new THREE.TextureLoader();
  const arriving: Promise<void>[] = [];
  const picture = (src: string) => { let done = () => {}; arriving.push(new Promise((r) => { done = r; })); const tx = loader.load(src, () => { dirty = true; done(); }, undefined, () => done()); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = maxAniso; return tx; };
  let dirty = true;


  // ---------- materials ----------
  const mat = (color: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const M = {
    wall: new THREE.MeshStandardMaterial({ color: 0xe9e2d3, roughness: 0.92, normalMap: kit.plaster, normalScale: new THREE.Vector2(0.5, 0.5) }), floor: new THREE.MeshStandardMaterial({ map: kit.floor, roughness: 0.5 }), wood: new THREE.MeshStandardMaterial({ map: kit.oak, roughness: 0.55 }), deck: openAir(new THREE.MeshStandardMaterial({ map: kit.deck, roughness: 0.7 })),
    tiles: new THREE.MeshStandardMaterial({ map: tiling("#f1efe8", "#c9c5ba", 4, 8, true), roughness: 0.28 }), stone: new THREE.MeshStandardMaterial({ map: tiling("#8f9691", "#7c827e", 2, 2, false), roughness: 0.55 }), paving: openAir(new THREE.MeshStandardMaterial({ map: kit.pavers, roughness: 0.9 })), roof: openAir(mat(0x2a3a36, 0.7)),
    trim: mat(0x25332f, 0.55), panel: mat(0x1d4a3e, 0.62), pale: mat(0xfdfdfb, 0.5), white: mat(0xf6f4ee, 0.32), cloth: mat(0x8d9c96, 0.95), green: mat(0x1f5a49, 0.85), leafy: mat(0x4f7d3a, 0.9), black: mat(0x101314, 0.42), metal: mat(0xaab2b3, 0.35, 0.8), steel: mat(0xc3c9ca, 0.3, 0.85), steelDark: mat(0x5c6466, 0.4, 0.8), screen: mat(0x0b0d0e, 0.95), amber: mat(0xc98a3b, 0.85), clay: mat(0xb5573d, 0.85), copper: mat(0xb9713f, 0.32, 0.85), red: mat(0xa8322a, 0.6), bread: mat(0xc98d4b, 0.85), liquor: mat(0x8a4a1c, 0.12, 0.1),
    glass: new THREE.MeshStandardMaterial({ color: 0xd8ebe6, transparent: true, opacity: 0.32, roughness: 0.05, depthWrite: false }),
  };
  type Mat = keyof typeof M;
  /** Tiles drawn once and repeated: rows of `n` by `rows` in each repeat, laid like bricks or in a grid. */
  function tiling(face: string, joint: string, n: number, rows: number, brick: boolean) {
    const c = document.createElement("canvas"); c.width = c.height = 512; const x = c.getContext("2d")!, w = 512 / n, h = 512 / rows; x.fillStyle = joint; x.fillRect(0, 0, 512, 512);
    for (let r = 0; r < rows; r++) for (let i = -1; i <= n; i++) { x.globalAlpha = 0.9 + ((i * 7 + r * 13 + 40) % 5) * 0.025; x.fillStyle = face; x.fillRect(i * w + (brick && r % 2 ? w / 2 : 0) + 1.5, r * h + 1.5, w - 3, h - 3); } x.globalAlpha = 1;
    const tx = new THREE.CanvasTexture(c); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = maxAniso; return tx;
  }
  // Soft shade where walls, floor and ceiling meet, worked out from the wall positions: [x, z, half width, half depth].
  const WALLS = [[0, 5.5, 8.08, 0.08], [0, -6.5, 8.08, 0.08], [-8, -0.5, 0.08, 6], [8, -0.5, 0.08, 6], [2.75, -2.4, 5.25, 0.08], [-2.5, -3.55, 0.08, 2.95], [-5.25, -0.6, 2.75, 0.08]];
  const cornered = (m: THREE.MeshStandardMaterial) => { m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt; varying vec3 vUpN;").replace("#include <project_vertex>", "#include <project_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.)).xyz; vUpN = mat3(modelMatrix) * normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt; varying vec3 vUpN;
      float side(vec4 w) { vec2 d = abs(vAt.xz - w.xy) - w.zw; if (max(d.x, d.y) < .012) return 1.; return 1. - .3 * exp(-length(max(d, 0.)) / .3); }`)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
      if (abs(vAt.x) < 7.99 && vAt.z > -6.49 && vAt.z < 5.49) { float k = 1.; ${WALLS.map((w) => `k *= side(vec4(${w.map((n) => n.toFixed(3)).join()}));`).join(" ")} if (abs(vUpN.y) < .5) k *= (1. - .3 * exp(-max(vAt.y, 0.) / .22)) * (1. - .22 * exp(-max(3. - vAt.y, 0.) / .3)); reflectedLight.indirectDiffuse *= k; reflectedLight.directDiffuse *= mix(1., k, .7); }`);
  }; return m; };
  cornered(M.wall); cornered(M.floor); cornered(M.stone);
  for (const tx of [kit.floor, kit.oak, kit.deck, kit.pavers, kit.lawn]) tx.anisotropy = maxAniso;
  /** Metres covered by one repeat of the picture, so planks and tiles are the right size on every part. */
  const SPAN: Partial<Record<Mat, number>> = { floor: 2.2, wood: 1.1, deck: 1.8, paving: 2.4, wall: 2, tiles: 0.8, stone: 0.9 };
  const parts = new Map<Mat, THREE.BufferGeometry[]>();
  const add = (m: Mat, g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0) => {
    const f = g.index ? g.toNonIndexed() : g; f.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0)).setPosition(x, y, z));
    const span = SPAN[m]; if (span) { const p = f.attributes.position, n = f.attributes.normal, uv = f.attributes.uv; for (let i = 0; i < p.count; i++) { const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i)), c = Math.abs(n.getZ(i)); uv.setXY(i, (a > b && a > c ? p.getZ(i) : p.getX(i)) / span, (b >= a && b >= c ? p.getZ(i) : p.getY(i)) / span); } }
    parts.set(m, [...(parts.get(m) ?? []), f]);
  };
  const box = (m: Mat, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => add(m, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, ry);
  const soft = (m: Mat, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.06, ry = 0) => add(m, new RoundedBoxGeometry(w, h, d, 3, Math.min(r, Math.min(w, h, d) * 0.49)), x, y + h / 2, z, ry);
  const rod = (m: Mat, r: number, h: number, x: number, y: number, z: number, r2 = r) => add(m, new THREE.CylinderGeometry(r2, r, h, 20), x, y + h / 2, z);

  /** Draws one of the props at a place in the room, turned by `ry`. */
  const place = (draw: (p: props.Pen) => void, x: number, y: number, z: number, ry = 0) => {
    const at = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    const put3 = (m: props.PropMat, g: THREE.BufferGeometry, a: number, b: number, c: number, r = 0, rx = 0) => { const f = g.index ? g.toNonIndexed() : g; f.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, r, 0, "YXZ")).setPosition(a, b, c)); f.applyMatrix4(at); add(m, f, 0, 0, 0); };
    draw({ box: (m, w, h, d, a, b, c, r) => put3(m, new THREE.BoxGeometry(w, h, d), a, b + h / 2, c, r), soft: (m, w, h, d, a, b, c, r = 0.02, turn = 0) => put3(m, new RoundedBoxGeometry(w, h, d, 2, Math.min(r, Math.min(w, h, d) * 0.49)), a, b + h / 2, c, turn), rod: (m, r, h, a, b, c, r2 = r) => put3(m, new THREE.CylinderGeometry(r2, r, h, 20), a, b + h / 2, c), add: put3 });
  };
  /** A picture drawn in code: signs, the menu, prints. */
  const drawn = (w: number, h: number, draw: (x: CanvasRenderingContext2D) => void) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")!); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = maxAniso; return tx; };
  function paper() {
    const c = document.createElement("canvas"); c.width = 128; c.height = 256; const x = c.getContext("2d")!; x.fillStyle = "#fbfaf4"; x.fillRect(0, 0, 128, 256); x.fillStyle = "#222";
    x.fillRect(38, 18, 52, 9); for (let i = 0; i < 7; i++) { x.fillRect(12, 48 + i * 20, 46 + ((i * 13) % 24), 5); x.fillRect(90, 48 + i * 20, 26, 5); } x.fillRect(12, 200, 34, 10); x.fillRect(78, 200, 38, 10); x.fillRect(12, 190, 104, 2);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
  }

  /** A copy of a model from the kit. */
  const put = (name: string, x: number, y: number, z: number, ry = 0, size = 1) => { const o = kit.models.getObjectByName(name)!.clone(); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(size); scene.add(o); return o; };
  const PI = Math.PI;

  // ---------- building ----------
  const H = 3;
  /** A wall from a to b with holes [from, to, bottom, top]. */
  function wall(axis: "x" | "z", at: number, a: number, b: number, holes: [number, number, number, number][] = []) {
    const piece = (p: number, q: number, y0: number, y1: number) => { if (q - p < 0.001 || y1 - y0 < 0.001) return; if (axis === "x") box("wall", q - p, y1 - y0, 0.16, (p + q) / 2, y0, at); else box("wall", 0.16, y1 - y0, q - p, at, y0, (p + q) / 2); };
    let from = a;
    for (const [p, q, y0, y1] of holes) { piece(from, p, 0, H); piece(p, q, 0, y0); piece(p, q, y1, H); from = q; }
    piece(from, b, 0, H);
  }
  wall("x", 5.5, -8.08, 8.08, [[-7.2, -1.6, 0.5, 2.45], [-0.55, 0.55, 0, 2.25], [1.9, 7.3, 0.5, 2.45]]);
  wall("x", -6.5, -8.08, 8.08); wall("z", -8, -6.5, 5.5, [[1, 4.2, 0.9, 2.45]]); wall("z", 8, -6.5, 5.5, [[0.6, 4.2, 0, 2.45]]);
  wall("x", -2.4, -2.5, 8, [[-1.95, -0.25, 1.06, 2.1], [4, 5.05, 0, 2.25]]);
  wall("z", -2.5, -6.5, -0.6, [[-4.85, -3.75, 0, 2.25]]); wall("x", -0.6, -8, -2.5);
  box("floor", 16, 0.1, 7.9, 0, -0.1, 1.55); box("floor", 5.5, 0.1, 4.1, -5.25, -0.1, -4.45); box("stone", 10.5, 0.1, 4.1, 2.75, -0.1, -4.45); box("trim", 16.5, 0.16, 12.5, 0, -0.27, -0.5);
  // window and door frames
  const frame = (axis: "x" | "z", at: number, a: number, b: number, y0: number, y1: number, bars = 1) => {
    const p = (w: number, h: number, u: number, y: number) => axis === "x" ? box("trim", w, h, 0.2, u, y, at) : box("trim", 0.2, h, w, at, y, u);
    p(b - a, 0.05, (a + b) / 2, y1 - 0.05); if (y0 > 0) p(b - a, 0.05, (a + b) / 2, y0);
    for (let i = 0; i <= bars + 1; i++) p(0.05, y1 - y0, a + 0.025 + ((b - a - 0.05) * i) / (bars + 1), y0);
  };
  frame("x", 5.5, -7.2, -1.6, 0.5, 2.45, 3); frame("x", 5.5, 1.9, 7.3, 0.5, 2.45, 3); frame("z", -8, 1, 4.2, 0.9, 2.45, 2); frame("z", 8, 0.6, 4.2, 0, 2.45, 2); frame("x", 5.5, -0.55, 0.55, 0, 2.25, 0); frame("x", -2.4, 4, 5.05, 0, 2.25, 0); frame("z", -2.5, -4.85, -3.75, 0, 2.25, 0); frame("x", -2.4, -1.95, -0.25, 1.06, 2.1, 0);
  box("trim", 3.4, 0.1, 1.2, 0.3, 2.58, 6.05);   // canopy over the door
  // panelling round the dining room, with a rail on top
  const panel = (axis: "x" | "z", at: number, a: number, b: number) => { const n = Math.max(1, Math.round((b - a) / 0.62)), w = (b - a) / n, o = 0.02 * Math.sign(at === -8 ? 1 : at === 8 ? -1 : at === 5.5 ? -1 : 1), face = at + (Math.sign(o) * 0.095);
    if (axis === "x") { box("panel", b - a, 0.98, 0.02, (a + b) / 2, 0.02, face); box("trim", b - a, 0.04, 0.06, (a + b) / 2, 1, face + o); for (let i = 0; i < n; i++) box("panel", w - 0.13, 0.7, 0.018, a + w * (i + 0.5), 0.16, face + o * 0.8); }
    else { box("panel", 0.02, 0.98, b - a, face, 0.02, (a + b) / 2); box("trim", 0.06, 0.04, b - a, face + o, 1, (a + b) / 2); for (let i = 0; i < n; i++) box("panel", 0.018, 0.7, w - 0.13, face + o * 0.8, 0.16, a + w * (i + 0.5)); } };
  panel("x", -0.6, -7.9, -2.42); panel("x", -2.4, -2.4, -0.1); panel("x", -2.4, 5.1, 7.9); panel("z", -8, -0.5, 0.95); panel("z", -8, 4.25, 5.4); panel("z", 8, -2.3, 0.55);
  // tiled kitchen and bar walls
  box("tiles", 10.36, 2.3, 0.02, 2.74, 0, -6.408); box("tiles", 0.02, 2.3, 3.9, 7.908, 0, -4.45); box("tiles", 1.7, 0.75, 0.02, -1.1, 0.3, -2.492); box("tiles", 4.2, 2.3, 0.02, 1.85, 0, -2.492); box("tiles", 2.8, 2.3, 0.02, 6.5, 0, -2.492);

  // ---------- dining room ----------
  /** A table for two or four, laid for dinner. */
  const table = (x: number, z: number, seats: number[], size = 0.76, meals: (0 | 1 | 2 | null)[] = []) => {
    put("round", x, 0, z, x + z, size); const top = size * 1.0035, r = size * 0.7;
    seats.forEach((a, i) => { const sx = Math.sin(a), sz = Math.cos(a); put("chair", x + sx * (r + 0.26), 0, z + sz * (r + 0.26), a + PI, 1); const meal = meals[i], served = meal !== null && meal !== undefined; place((p) => props.tableSetting(p, served), x + sx * (r - 0.19), top, z + sz * (r - 0.19), a); if (served) place((p) => props.platedMeal(p, meal), x + sx * (r - 0.19), top, z + sz * (r - 0.19), a); });
    put("vase", x, top, z, x, 0.42); place(props.condiments, x + 0.02, top, z - 0.13, x);
  };
  table(3, 3.75, [0.6, 2.2, 3.7, 5.3], 0.78, [2, null, 0, 1]); table(5.95, 3.85, [0.1, 1.7, 3.2, 4.8], 0.78, [null, 1, 2]); table(6.55, 0.9, [0.8, 3.9], 0.74, [0]);
  table(-3.3, 3.7, [0.9, 2.4, 4, 5.6], 0.78, [1, null, 2]); table(-6.2, 3.55, [0.3, 1.8, 3.4, 5], 0.78, [0, null, 1]);
  for (const x of [-7, -5.25, -3.5]) { place(props.booth, x, 0, -0.16); put("round2", x, 0, 0.62, x); put("chair", x, 0, 1.32, PI + (x % 1) * 0.3); place((p) => props.platedMeal(p, x < -6 ? 2 : x < -4 ? 1 : 0), x, 0.755, 0.45); place(props.glassRow, x, 0.755, 0.74); }
  const plant = (x: number, z: number, s = 1, y = 0) => put("pot", x, y, z, x * 7 + z * 3, s);
  plant(1.35, 5.05, 1.1); plant(7.5, 5, 1.3); plant(-7.5, 5, 1.3); plant(-2.05, -1.2, 1.25); plant(7.5, -1.9, 1.2); plant(7.55, -0.1, 1);
  place(props.hostStand, -2.05, 0, 4.75, 0.9);
  // ---------- bar and till ----------
  place((p) => props.barCounter(p, 3.6), 1.05, 0, -0.55); place((p) => props.backBar(p, 3.2), 0.95, 0, -2.13);
  for (const x of [-0.35, 0.4, 1.15, 1.9]) put("barstool", x, 0, 0.12, x * 3, 1);
  const BAR = 1.08; place(props.espressoMachine, -0.15, BAR, -0.62, PI); place(props.coffeeGrinder, 0.42, BAR, -0.62, PI); place(props.cakeDome, 0.86, BAR, -0.42); place(props.glassRow, 1.3, BAR, -0.72); put("wine", 0.2, 0.92, -2.0, 0, 0.9);
  const TILL = 0.62;   // the way the till is turned, towards the people who use it
  place(props.receiptPrinter, 2.02, BAR, -0.45, TILL); place(props.cardTerminal, 2.32, BAR, -0.3, TILL + 0.3);
  { const c = Math.cos(TILL), s = Math.sin(TILL); soft("black", 0.275, 0.6, 0.02, 2.62 - s * 0.012, BAR + 0.05, -0.55 - c * 0.012, 0.012, TILL); box("trim", 0.18, 0.012, 0.18, 2.62 - s * 0.05, BAR, -0.55 - c * 0.05, TILL); box("trim", 0.05, 0.2, 0.03, 2.62 - s * 0.04, BAR, -0.55 - c * 0.04, TILL); }
  // ---------- kitchen ----------
  place(props.uprightFridge, 3.35, 0, -6); place(props.fryer, 2.2, 0, -5.98); place(props.cookingRange, 1.15, 0, -5.98); place(props.cookingRange, -0.12, 0, -5.98); place(props.extractorHood, 0.95, 2.02, -5.86); place((p) => props.prepTable(p, 1.5), -1.6, 0, -6.02);
  place(props.uprightFridge, 6.9, 0, -6); place(props.sinkUnit, 5.2, 0, -5.98); place((p) => props.prepTable(p, 2), 6.5, 0, -2.85, PI);
  place((p) => props.prepTable(p, 2), -1.1, 0, -2.86, PI); place((p) => props.passShelf(p, 1.9), -1.1, 0.9, -2.72, PI); place((p) => props.prepTable(p, 2), 1.2, 0, -2.86, PI);
  for (const [x, k] of [[-1.62, 0], [-1.1, 1], [-0.6, 2]] as const) place((p) => props.platedMeal(p, k), x, 0.9, -3.0, 0.4);
  put("board", 0.75, 0.91, -2.95, 0.3, 1.1); put("lime", 0.7, 0.94, -2.93); put("lime", 0.82, 0.94, -2.9, 2); put("enamel", 1.5, 0.91, -2.9, 0.5, 1.2); put("pan", 1.53, 0.9, -5.81, 0.5, 1.5); put("pan", 0.77, 0.9, -5.81, -0.4, 1.3); put("enamel", -0.5, 0.9, -5.81, 1, 1.5); put("pan", 0.26, 0.9, -5.81, 0.2, 1.4); put("board", -1.75, 0.91, -5.95, 1.2, 1.2); put("extinguisher", 3.62, 0.7, -2.56, PI, 0.9);
  // the kitchen board hangs from the ceiling over the aisle
  const KDS = { x: 1.25, y: 1.9, z: -3.34, turn: PI / 2 + 0.2 }; soft("black", 1.34, 1.04, 0.045, KDS.x, KDS.y - 0.52, KDS.z, 0.012, KDS.turn); rod("trim", 0.022, H - KDS.y - 0.5, KDS.x, KDS.y + 0.5, KDS.z);
  // ---------- office with the network cabinet ----------
  place(props.networkRack, -7.2, 0, -6.08);
  soft("wood", 2.5, 0.05, 0.8, -5.3, 0.72, -6.02, 0.02); for (const x of [-6.45, -4.15]) box("trim", 0.06, 0.72, 0.7, x, 0, -6.02); for (const x of [-5.95, -4.75]) { box("black", 0.98, 0.66, 0.035, x, 0.96, -6.2); rod("trim", 0.028, 0.2, x, 0.77, -6.24); box("trim", 0.34, 0.014, 0.2, x, 0.77, -6.2); } box("trim", 0.44, 0.02, 0.15, -5, 0.77, -5.82); soft("black", 0.07, 0.03, 0.11, -4.66, 0.77, -5.8, 0.012);
  put("lounge", -3.75, 0, -5.25, PI + 0.9, 0.95); put("cabinet", -7.6, 0, -3.1, PI / 2, 0.95); plant(-7.6, -2.3, 0.6, 0.645); for (let i = 0; i < 6; i++) box((["green", "amber", "pale", "clay", "cloth", "green"] as const)[i], 0.2, 0.24 + (i % 3) * 0.03, 0.05, -7.62, 0.645, -3.9 + i * 0.06);
  // prints on the dining walls
  for (const [x, m] of [[-7, "clay"], [-5.25, "amber"], [-3.5, "green"]] as const) { box("trim", 0.62, 0.8, 0.03, x, 1.55, -0.5); box("pale", 0.56, 0.74, 0.02, x, 1.58, -0.486); box(m, 0.36, 0.42, 0.02, x, 1.76, -0.48); box("trim", 0.36, 0.05, 0.02, x, 1.68, -0.478); }

  // ---------- outside ----------
  const LAWN = 40, lawnMat = new THREE.MeshBasicMaterial({ map: kit.lawn, toneMapped: false, transparent: true, depthWrite: false }), lawnGeo = new THREE.RingGeometry(0.01, LAWN, 64, 16).rotateX(-PI / 2);
  { const p = lawnGeo.attributes.position, c: number[] = []; for (let i = 0; i < p.count; i++) { lawnGeo.attributes.uv.setXY(i, p.getX(i) / 3.1, p.getZ(i) / 3.1); c.push(1, 1, 1, 1 - step(LAWN * 0.45, LAWN, Math.hypot(p.getX(i), p.getZ(i)))); } lawnGeo.setAttribute("color", new THREE.Float32BufferAttribute(c, 4)); lawnMat.vertexColors = true; }
  const lawn = new THREE.Mesh(lawnGeo, lawnMat); lawn.position.y = GROUND + 0.01; scene.add(lawn);
  const shade = new THREE.Mesh(new THREE.CircleGeometry(24, 48).rotateX(-PI / 2), new THREE.ShadowMaterial({ opacity: 0.5, color: 0x0b1a08 })); shade.position.y = GROUND + 0.02; shade.receiveShadow = true; shade.renderOrder = 1; scene.add(shade);
  box("paving", 16.6, 0.05, 3.6, 0, -0.27, 7.55); box("paving", 2, 0.05, 6, 0, -0.268, 12.3); box("paving", 4.4, 0.05, 6, 5.6, -0.268, 12.3); box("paving", 2.4, 0.14, 1.2, 0, -0.27, 6.2);
  for (const [w, d, x, z] of [[0.1, 6, -1.05, 12.3], [0.1, 6, 1.05, 12.3], [0.1, 6, 3.35, 12.3], [0.1, 6, 7.85, 12.3]]) box("paving", w, 0.09, d, x, -0.27, z);   // kerbs
  put("car", 5.6, -0.22, 12);
  // terrace with parasols and a string of lamps
  box("deck", 5.2, 0.12, 7.2, 10.75, -0.2, 2.2); for (const [x, z, a] of [[10.3, 0.4, 0.35], [11.2, 3.9, 1.2]]) { put("patio", x, -0.08, z, a, 1.1); rod("trim", 0.028, 2.83, x, -0.08, z); add("amber", new THREE.ConeGeometry(1.55, 0.5, 8, 1, true), x, 2.5, z); add("amber", new THREE.CylinderGeometry(1.55, 1.55, 0.12, 8, 1, true), x, 2.19, z); }
  for (const [x, z] of [[13, -1.1], [13, 5.5], [8.4, 5.6]]) { rod("trim", 0.035, 2.9, x, -0.1, z); } plant(12.8, 0.6, 1.3, -0.08); plant(12.8, 4.5, 1.3, -0.08);
  // planters under the windows
  for (const [x, w] of [[-4.4, 5.4], [4.6, 5.2]]) { box("wood", w, 0.42, 0.46, x, -0.24, 5.98); box("trim", w + 0.04, 0.04, 0.5, x, 0.17, 5.98); for (let i = 0; i < Math.round(w / 0.62); i++) put("bed", x - w / 2 + 0.34 + i * 0.62, 0.12, 5.98, i * 2.3 + x, 1 + (i % 3) * 0.12); }
  put("chalkboard", -2.1, -0.22, 7.2, 0.35, 0.8);
  const BROAD = [{ x: -14, z: -6.5, height: 6.2, seed: 11 }, { x: 1.5, z: -13.5, height: 6.8, seed: 23 }, { x: 18.5, z: -10, height: 6.6, seed: 37 }, { x: -15.5, z: 8.5, height: 5.2, seed: 53 }], PALMS = [{ x: 11.2, z: -5.4, height: 6.4, seed: 7 }, { x: 17, z: -3.8, height: 5.2, seed: 19 }, { x: -12.3, z: 2, height: 5.4, seed: 31 }, { x: -7.5, z: -11.5, height: 6.8, seed: 43 }];
  { const trees = plantTrees(BROAD, PALMS, GROUND, maxAniso, openAir); scene.add(trees.group); for (const m of trees.leaves) foliage.push({ m, day: m.color.clone() }); }
  // grass blades beside the path, where the camera comes close
  { const blade = new THREE.BufferGeometry(), p: number[] = [], c: number[] = []; for (let i = 0; i < 6; i++) { const a = i * 1.05, r = 0.02 + (i % 3) * 0.012, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.05 + (i % 3) * 0.018, w = 0.005; p.push(x - w, 0, z, x + w, 0, z, x + Math.cos(a) * 0.03, h, z + Math.sin(a) * 0.03); c.push(0.2, 0.32, 0.09, 0.2, 0.32, 0.09, 0.5, 0.66, 0.26); }
    blade.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); blade.setAttribute("color", new THREE.Float32BufferAttribute(c.map((v) => v ** 1.6), 3)); let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, m = new THREE.Matrix4(), N = 9000, tufts = new THREE.InstancedMesh(blade, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }), N); let n = 0;
    while (n < N) { const x = -8 + rnd() * 11.2, z = 9.4 + rnd() * 5.5; if (Math.abs(x) < 1.12) continue; const k = 0.7 + rnd() * 0.8; tufts.setMatrixAt(n++, m.makeRotationY(rnd() * 6.3).scale(new THREE.Vector3(k, k, k)).setPosition(x, GROUND, z)); }
    scene.add(tufts); tinted.push(tufts.material as THREE.MeshBasicMaterial); }

  for (const [m, list] of parts) { const mesh = new THREE.Mesh(mergeGeometries(list), M[m]); mesh.castShadow = m !== "glass"; mesh.receiveShadow = true; scene.add(mesh); list.forEach((g) => g.dispose()); }
  kit.models.traverse((o) => { const x = o as THREE.Mesh; if (x.isMesh) prepare(x.material as THREE.MeshStandardMaterial); });
  scene.traverse((o) => { const x = o as THREE.Mesh; if (!x.isMesh || !(x.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return; x.receiveShadow = true; x.castShadow = !(x.material as THREE.Material).transparent; });
  /** Small corrections to the models' own materials. */
  function prepare(m: THREE.MeshStandardMaterial) {
    if (m.map) m.map.anisotropy = maxAniso; const n = m.name;
    if (/leaves|anthurium/.test(n)) { m.alphaTest = 0.38; m.alphaToCoverage = true; m.side = THREE.DoubleSide; m.roughness = 0.95; m.metalness = 0; m.metalnessMap = m.roughnessMap = null; }
    if (/leaves|anthurium/.test(n)) m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <alphatest_fragment>", "vec2 texel = vMapUv * vec2(textureSize(map, 0)); float far = max(0., .5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel))))); diffuseColor.a = min(1., diffuseColor.a * (1. + far * .55));\n#include <alphatest_fragment>"); };   // leaves keep their fullness far away
    if (/jacaranda|anthurium|patio|outdoor/.test(n)) openAir(m, 0.9);
    if (/Rim|Brake$|Disc|Interior|Hardware|Mirror|Dashboard/.test(n)) m.emissive.set(0);
    if (/^Glass/.test(n)) { m.color.set(0x0b1412); m.transparent = true; m.opacity = 0.72; m.roughness = 0.03; openAir(m, 1.4); }
    else if (/Paint 1/.test(n)) { m.color.set(0x0f4a44); m.metalness = 0.55; m.roughness = 0.24; openAir(m, 1.5); } else if (/Paint 2/.test(n)) { m.color.set(0x0b0f0f); m.metalness = 0.4; m.roughness = 0.25; openAir(m, 1.3); }
    else if (/Rim1/.test(n)) { m.color.set(0x9aa2a4); m.metalness = 0.95; m.roughness = 0.3; openAir(m); } else if (/^Rim2/.test(n)) { m.color.set(0x34393b); m.metalness = 0.8; m.roughness = 0.4; openAir(m, 0.7); } else if (/^Disc/.test(n)) { m.color.set(0x26292a); m.metalness = 0.6; m.roughness = 0.6; openAir(m, 0.6); } else if (/Interior|Tire|Rim|Mirror|Mechanical|Hardware|Brake$|Disc/.test(n) || n === "") { if (/Carmine/.test(n)) m.color.set(0x4a3527); if (/Tireside/.test(n)) { m.color.set(0x121314); m.roughness = 0.8; } openAir(m); }
    else if (/Headlight/.test(n)) { m.color.set(0xffffff); m.emissive.set(0xe8f2ff); m.emissiveIntensity = 0.7; } else if (/Brakelight/.test(n)) { m.color.set(0x7a0c0c); m.emissive.set(0xff2a1a); m.emissiveIntensity = 0.35; }
    else if (/wine_bottles.*(glass|wine|water)/.test(n)) { m.roughness = Math.min(m.roughness, 0.15); m.transparent = false; }
  }

  // soft contact shade under furniture and the car: [x, z, width, depth, height]
  { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d")!; x.filter = "blur(13px)"; x.fillStyle = "#000"; x.fillRect(28, 28, 72, 72); const under = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.62, depthWrite: false, toneMapped: false });
    for (const [a, b, w, d, y] of [[3, 3.75, 1.7, 1.7, 0.006], [5.95, 3.85, 1.7, 1.7, 0.006], [6.55, 0.9, 1.5, 1.5, 0.006], [-3.3, 3.7, 1.7, 1.7, 0.006], [-6.2, 3.55, 1.7, 1.7, 0.006], [-7, 0.1, 1.6, 1.3, 0.006], [-5.25, 0.1, 1.6, 1.3, 0.006], [-3.5, 0.1, 1.6, 1.3, 0.006], [1.05, -0.5, 3.7, 0.9, 0.006], [0.95, -2.1, 3.3, 0.7, 0.006], [0.9, -5.95, 4.4, 1, 0.006], [3.35, -6, 1.4, 0.9, 0.006], [6, -5.95, 3.2, 1, 0.006], [0, -2.85, 4.4, 0.9, 0.006], [6.5, -2.85, 2.1, 0.9, 0.006], [-7.2, -6.05, 0.8, 0.8, 0.006], [-5.3, -6, 2.6, 0.9, 0.006], [-3.75, -5.25, 0.9, 0.9, 0.006], [-7.6, -3.1, 0.65, 2.4, 0.006], [5.6, 12, 2.3, 5, -0.205], [10.3, 0.4, 1.6, 2, -0.07], [11.2, 3.9, 2, 1.6, -0.07]]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.6, d * 1.6).rotateX(-PI / 2), under); o.position.set(a, y, b); o.renderOrder = 2; scene.add(o); } }


  // ---------- moving and glowing things ----------
  const glow = (color: number, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = scene) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); parent.add(o); return o; };
  const glass = openAir(new THREE.MeshStandardMaterial({ color: 0xbfe0dc, transparent: true, opacity: 0.2, roughness: 0.03, depthWrite: false }), 2);
  mesh(new THREE.PlaneGeometry(5.6, 1.95), glass, -4.4, 1.475, 5.5); mesh(new THREE.PlaneGeometry(5.4, 1.95), glass, 4.6, 1.475, 5.5); mesh(new THREE.PlaneGeometry(3.2, 1.55).rotateY(PI / 2), glass, -8, 1.675, 2.6);

  // roof: lifts away for the two overviews
  const roofMat = M.roof, ceilingMat = cornered(mat(0xf1efe8, 0.95)), roof = new THREE.Group();
  roofMat.transparent = ceilingMat.transparent = true;
  const slab = mesh(new THREE.BoxGeometry(17, 0.24, 13), roofMat, 0, H + 0.17, -0.5, roof), ceiling = mesh(new THREE.BoxGeometry(16, 0.04, 12), ceilingMat, 0, H + 0.025, -0.5, roof); slab.castShadow = true; ceiling.receiveShadow = true; scene.add(roof);

  // striped awnings and the name over the door
  { const c = document.createElement("canvas"); c.width = 64; c.height = 8; const x = c.getContext("2d")!; x.fillStyle = "#f3eee0"; x.fillRect(0, 0, 64, 8); x.fillStyle = "#1c5445"; x.fillRect(0, 0, 32, 8);
    const stripe = new THREE.CanvasTexture(c); stripe.wrapS = THREE.RepeatWrapping; stripe.colorSpace = THREE.SRGBColorSpace; stripe.anisotropy = maxAniso; const cloth = openAir(new THREE.MeshStandardMaterial({ map: stripe, side: THREE.DoubleSide, roughness: 0.9 }));
    for (const [x0, w] of [[-4.4, 6], [4.75, 5.8]]) { const tile = (g: THREE.BufferGeometry) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / 0.5); return g; }; const top = mesh(tile(new THREE.PlaneGeometry(w, 1.2).rotateX(-1.16)), cloth, x0, 2.62, 6.14), edge = mesh(tile(new THREE.PlaneGeometry(w, 0.2)), cloth, x0, 2.28, 6.69); top.castShadow = edge.castShadow = true; } }
  const signMat = new THREE.MeshStandardMaterial({ map: drawn(1024, 224, (x) => { x.fillStyle = "#14382f"; x.fillRect(0, 0, 1024, 224); x.strokeStyle = "#d9b26a"; x.lineWidth = 6; x.strokeRect(16, 16, 992, 192); x.fillStyle = "#f6ecd2"; x.textAlign = "center"; x.font = "700 118px Georgia, 'Times New Roman', serif"; x.fillText("MGAHAWA", 512, 134); x.fillStyle = "#d9b26a"; x.font = "600 34px Georgia, 'Times New Roman', serif"; x.fillText("RESTAURANT  &  BAR", 512, 184); }), roughness: 0.6 }); signMat.emissive.set(0xffffff); signMat.emissiveMap = signMat.map; signMat.emissiveIntensity = 0;
  mesh(new THREE.PlaneGeometry(3.2, 0.7), signMat, 0.3, 3.02, 6.56); const signBack = mesh(new THREE.BoxGeometry(3.28, 0.78, 0.08), M.trim, 0.3, 3.02, 6.51); signBack.castShadow = true;

  const wallLamp = new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xffc873, emissiveIntensity: 0 });
  // front door with its lock
  const door = new THREE.Group(); door.position.set(-0.5, 0, 5.5); scene.add(door);
  { const w = 1, bar = (a: number, b: number, x: number, y: number) => { const o = mesh(new THREE.BoxGeometry(a, b, 0.055), M.green, x, y, 0, door); o.castShadow = true; }; bar(0.13, 2.2, 0.065, 1.1); bar(0.13, 2.2, w - 0.065, 1.1); bar(w - 0.26, 0.16, w / 2, 2.12); bar(w - 0.26, 0.55, w / 2, 0.275); bar(w - 0.26, 0.09, w / 2, 1.2); mesh(new THREE.BoxGeometry(w - 0.26, 1.5, 0.012), glass, w / 2, 1.3, 0, door); }
  for (const [x, z] of [[-0.95, 5.64], [7.72, 5.64], [-7.72, 5.64]]) { mesh(new THREE.BoxGeometry(0.1, 0.26, 0.1), M.black, x, 1.85, z); mesh(new THREE.BoxGeometry(0.07, 0.012, 0.07), wallLamp, x, 1.716, z); mesh(new THREE.BoxGeometry(0.07, 0.012, 0.07), wallLamp, x, 1.984, z); }
  mesh(new RoundedBoxGeometry(0.085, 0.3, 0.05, 3, 0.02), M.black, 0.925, 1.12, 0.05, door); mesh(new RoundedBoxGeometry(0.17, 0.035, 0.035, 2, 0.015), M.metal, 0.85, 1.04, 0.1, door);
  const lockLight = mesh(new THREE.CircleGeometry(0.02, 20), glow(0xff5a4a), 0.925, 1.21, 0.077, door);
  mesh(new RoundedBoxGeometry(0.09, 0.2, 0.04, 3, 0.02), M.black, 0.82, 1.3, 5.6); mesh(new THREE.RingGeometry(0.018, 0.028, 24), glow(0x7fd6ff), 0.82, 1.25, 5.623);   // doorbell
  // dome camera and what it sees
  const cam = new THREE.Group(); cam.position.set(1.25, 2.56, 6.1); scene.add(cam);
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.07, 32), M.pale, 0, -0.02, 0, cam); mesh(new THREE.SphereGeometry(0.115, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0c1112, roughness: 0.08, metalness: 0.5 }), 0, -0.05, 0, cam);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.9, 40, 1, true).translate(0, -1.45, 0).rotateX(-0.5), Object.assign(glow(SIGNAL, 0), { side: THREE.DoubleSide })); cone.position.set(0, -0.12, 0); cam.add(cone);
  // access point and its waves
  const AP = new THREE.Vector3(3.6, 2.92, 2.4);
  mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.05, 40), M.pale, AP.x, AP.y + 0.03, AP.z); mesh(new THREE.TorusGeometry(0.1, 0.008, 8, 40).rotateX(Math.PI / 2), glow(0x5fd0ff), AP.x, AP.y, AP.z);
  const waves = [0, 1, 2, 3].map(() => mesh(new THREE.TorusGeometry(1, 0.006, 6, 90).rotateX(Math.PI / 2), glow(SIGNAL, 0), AP.x, AP.y, AP.z));
  // lamps: pendants over the bar and the tables, shades over the booths, a string of bulbs on the terrace
  const globes: THREE.MeshStandardMaterial[] = [];
  const shine = (o: THREE.Object3D) => o.traverse((c) => { const g = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (g && /glass|globe/.test(g.name)) { g.emissive.set(0xffc873); g.emissiveIntensity = 0; if (!globes.includes(g)) globes.push(g); } });
  for (const x of [-0.2, 0.8, 1.8]) shine(put("pendant", x, H - 1.17, -0.42, x));
  for (const [x, z] of [[3, 3.75], [5.95, 3.85], [-3.3, 3.7], [-6.2, 3.55], [-7, 0.6], [-5.25, 0.6], [-3.5, 0.6]]) { const o = put("lamp", x, H, z, x, 0.85); shine(o); mesh(new THREE.SphereGeometry(0.055, 16, 12), wallLamp, x, H - 1.03, z); }
  const bulbs: V3[] = [], string = (a: V3, b: V3, n: number) => { const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.7, (a[2] + b[2]) / 2), new THREE.Vector3(...b)); mesh(new THREE.TubeGeometry(c, 30, 0.008, 5), M.black); for (let i = 1; i < n; i++) { const p = c.getPoint(i / n); bulbs.push([p.x, p.y - 0.05, p.z]); } };
  string([8.1, 2.75, 5.4], [13, 2.75, 5.5], 9); string([13, 2.75, 5.5], [13, 2.75, -1.1], 11); string([13, 2.75, -1.1], [8.1, 2.75, -1.1], 9);
  { const all = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 12, 8), wallLamp, bulbs.length), m = new THREE.Matrix4(); bulbs.forEach((b, i) => all.setMatrixAt(i, m.makeTranslation(...b))); scene.add(all); }
  const lampLights = ([[0.8, 1.9, 0.2, 7, 0xffc98a], [0.9, 2.3, -1.5, 5, 0xffc98a], [4.4, 2.1, 3.2, 10, 0xffc98a], [-5, 2.1, 2, 11, 0xffc98a], [1.6, 2.5, -4.3, 15, 0xfff0dc], [6, 2.5, -4.3, 8, 0xfff0dc], [-5.4, 2.4, -4.2, 11, 0xffdcb0], [10.8, 2.2, 2.2, 9, 0xffc98a], [0.3, 2.3, 7, 6, 0xffc98a]] as const).map(([x, y, z, power, tint]) => { const l = new THREE.PointLight(tint, 0, 9, 1.8); l.position.set(x, y, z); scene.add(l); return { l, power }; });
  // strip under the bottles, and the heat lamps over the pass
  const stripMat = glow(0xffc873, 0), heat = glow(0xff8a3c, 0); for (const y of [1.24, 1.62, 2]) mesh(new THREE.BoxGeometry(3, 0.01, 0.012), stripMat, 0.95, y, -2.27); for (const x of [-1.575, -0.625]) mesh(new THREE.CircleGeometry(0.085, 24).rotateX(PI / 2), heat, x, 1.15, -2.72);
  // gas flames and steam
  const flames = new THREE.InstancedMesh(new THREE.ConeGeometry(0.009, 0.034, 6), glow(0x59a8ff, 0.9), 72), flameAt: V3[] = []; for (const [bx, bz] of [[1.53, -5.81], [0.77, -5.81], [-0.5, -5.81], [0.26, -5.81]]) for (let i = 0; i < 18; i++) flameAt.push([bx + Math.cos(i * 0.349) * 0.075, 0.882, bz + Math.sin(i * 0.349) * 0.075]); scene.add(flames);
  const mist = drawn(128, 128, (x) => { const g = x.createRadialGradient(64, 64, 4, 64, 64, 62); g.addColorStop(0, "#ffffffaa"); g.addColorStop(1, "#ffffff00"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
  const steam = Array.from({ length: 9 }, (_, i) => { const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: mist, transparent: true, opacity: 0, depthWrite: false })); o.userData = { x: [-0.5, 0.77, 1.53][i % 3], z: -5.81, k: i / 9 }; scene.add(o); return o; });
  // switch ports and lights
  const portGeo = new THREE.BoxGeometry(0.019, 0.018, 0.005), ports = new THREE.InstancedMesh(portGeo, glow(0xffffff), 60), m4 = new THREE.Matrix4(), hue = new THREE.Color();
  for (let i = 0; i < 48; i++) ports.setMatrixAt(i, m4.makeTranslation(-7.43 + (i % 24) * 0.02, 1.212 + Math.floor(i / 24) * 0.021, -5.772)); for (let i = 48; i < 60; i++) ports.setMatrixAt(i, m4.makeTranslation(-7.42 + (i - 48) * 0.028, 0.995, -5.772));
  scene.add(ports);
  // screens
  /** Product screens are read, not just seen: sample them a little sharper than the graphics chip would. */
  const crisp = (o: THREE.Mesh) => { (o.material as THREE.Material).onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "diffuseColor *= texture2D( map, vMapUv, -0.7 );"); }; };
  const screen = (tx: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number) => { const o = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), x, y, z); o.rotation.y = ry; return o; };
  crisp(screen(picture("/site/till-restaurant.webp"), 0.252, 0.56, 2.62, BAR + 0.35, -0.55, TILL)); crisp(screen(picture("/site/kitchen-tickets.webp"), 1.3, 0.998, KDS.x + Math.sin(KDS.turn) * 0.024, KDS.y, KDS.z + Math.cos(KDS.turn) * 0.024, KDS.turn));
  crisp(screen(picture("/site/restaurant-reports.webp"), 0.94, 0.5875, -4.75, 1.29, -6.181, 0));
  { const lean = -0.32, o = screen(picture("/site/waiter-tables.webp"), 0.21, 0.467, 2.36, 1.018, 3.9, -0.9); o.rotation.order = "YXZ"; o.rotation.x = lean; const back = mesh(new RoundedBoxGeometry(0.226, 0.487, 0.012, 3, 0.005), M.black, 2.36 + 0.0065 * Math.sin(0.9), 1.016, 3.9 - 0.0065 * Math.cos(0.9)); back.rotation.order = "YXZ"; back.rotation.set(lean, -0.9, 0); }
  const receipt = screen(paper(), 0.075, 0.15, 2.02 + Math.sin(TILL) * 0.02, BAR + 0.205, -0.45 + Math.cos(TILL) * 0.02, TILL); (receipt.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
  const menu = drawn(1024, 768, (x) => { x.fillStyle = "#1b211f"; x.fillRect(0, 0, 1024, 768); x.fillStyle = "#f4ead2"; x.textAlign = "center"; x.font = "700 84px Georgia, 'Times New Roman', serif"; x.fillText("Karibu", 512, 120); x.fillStyle = "#d9b26a"; x.fillRect(362, 152, 300, 4); x.font = "500 50px Georgia, 'Times New Roman', serif"; [["Chips Kuku", "8,000"], ["Pilau", "6,000"], ["Samaki Choma", "15,000"], ["Mishkaki", "5,000"], ["Ugali Nyama", "7,000"], ["Juisi ya Embe", "3,500"]].forEach(([a, b], i) => { const y = 246 + i * 86; x.fillStyle = "#f4ead2"; x.textAlign = "left"; x.fillText(a, 120, y); x.textAlign = "right"; x.fillStyle = "#e9e24a"; x.fillText(b, 904, y); x.fillStyle = "#ffffff30"; x.fillRect(120, y + 20, 784, 2); }); });
  const chalk = drawn(512, 768, (x) => { x.fillStyle = "#f4ead2"; x.textAlign = "center"; x.font = "italic 700 92px Georgia, 'Times New Roman', serif"; x.fillText("Karibu", 256, 190); x.fillStyle = "#e9e24a"; x.fillRect(156, 226, 200, 5); x.fillStyle = "#f4ead2"; x.font = "500 54px Georgia, 'Times New Roman', serif"; ["Leo:", "Samaki Choma", "Pilau", "Juisi ya Embe"].forEach((w, i) => x.fillText(w, 256, 330 + i * 92)); });
  { const g = new THREE.Group(), o = mesh(new THREE.PlaneGeometry(0.62, 0.93), new THREE.MeshStandardMaterial({ map: chalk, transparent: true, roughness: 1, depthWrite: false }), 0, 0.68, 0.222, g); o.rotation.x = -0.235; g.position.set(-2.1, -0.22, 7.2); g.rotation.y = 0.35; scene.add(g); }
  const card = new THREE.MeshStandardMaterial({ map: menu, roughness: 0.9 }); mesh(new THREE.PlaneGeometry(1.5, 1.1), card, 6.5, 1.85, -2.295); mesh(new THREE.BoxGeometry(1.58, 1.18, 0.03), M.wood, 6.5, 1.85, -2.312);
  const feed = new THREE.WebGLRenderTarget(640, 400, { type: THREE.HalfFloatType }), eye = new THREE.PerspectiveCamera(74, 1.6, 0.1, 80); eye.position.set(1.25, 2.35, 6.5); eye.lookAt(2.9, 0, 12.5);
  const feedMat = new THREE.MeshBasicMaterial({ map: feed.texture, toneMapped: false }); mesh(new THREE.PlaneGeometry(0.94, 0.5875), feedMat, -5.95, 1.29, -6.181);
  const rec = mesh(new THREE.CircleGeometry(0.012, 16), glow(0xff4a3d), -6.38, 1.55, -6.178);
  // cables from the cabinet to everything else, drawn in at the end
  const HUB: V3 = [-7.2, 1.75, -6.08], ends: V3[] = [[1.25, 2.6, 6.1], [0.42, 1.15, 5.55], [3.6, 2.95, 2.4], [0.8, 2.1, -0.42], [2.62, 1.8, -0.55], [2.02, 1.35, -0.45], [1.25, 2.3, -3.42], [-4.75, 1.65, -6.2], [-5.95, 1.65, -6.2]];
  const cableMat = Object.assign(glow(SIGNAL, 0), { depthTest: false }), cables = ends.map((e) => {
    const path = new THREE.CatmullRomCurve3([new THREE.Vector3(...HUB), new THREE.Vector3(HUB[0], 3.3, HUB[2]), new THREE.Vector3((HUB[0] + e[0]) / 2, 3.4, (HUB[2] + e[2]) / 2), new THREE.Vector3(e[0], 3.25, e[2]), new THREE.Vector3(...e)], false, "centripetal");
    const c = mesh(new THREE.TubeGeometry(path, 80, 0.035, 6), cableMat); c.renderOrder = 5; const dot = mesh(new THREE.SphereGeometry(0.13, 20, 14), cableMat, ...e); dot.renderOrder = 6; const pulse = mesh(new THREE.SphereGeometry(0.075, 14, 10), Object.assign(glow(0xffffff, 0), { depthTest: false })); pulse.renderOrder = 7;
    return { c, dot, pulse, path, count: c.geometry.index!.count };
  });
  const hubDot = mesh(new THREE.SphereGeometry(0.22, 24, 16), cableMat, ...HUB); hubDot.renderOrder = 6;

  // ---------- light ----------
  const sun = new THREE.DirectionalLight(0xffffff, 3); sun.position.set(14, 12.5, 9); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 45 }); scene.add(sun);
  const fill = new THREE.HemisphereLight(0xffffff, 0xcabfa8, 1); scene.add(fill);

  // ---------- camera path ----------
  const ts = SHOTS.map((s) => s[0]); let paths: ((t: number) => number)[] = [];
  let width = 1, height = 1, ratio = sharpness, phone = false;
  const lens = [1, 2, 3, 4].map((c) => curve(PHONE.map((p) => p[0]), PHONE.map((p) => p[c])));
  function plan() {
    const back = phone ? 1 : Math.min(1.95, Math.max(1, 1.5 / camera.aspect)), rows = SHOTS.map(([, p, l, whole]) => {
      const k = whole ? back : 1, pos = p.map((v, i) => l[i] + (v - l[i]) * k), d = l.map((v, i) => v - pos[i]);
      return [...pos, Math.atan2(-d[0], -d[2]), Math.atan2(d[1], Math.hypot(d[0], d[2]))];
    });
    for (let i = 1; i < rows.length; i++) { while (rows[i][3] - rows[i - 1][3] > Math.PI) rows[i][3] -= 2 * Math.PI; while (rows[i][3] - rows[i - 1][3] < -Math.PI) rows[i][3] += 2 * Math.PI; }
    paths = [0, 1, 2, 3, 4].map((c) => curve(ts, rows.map((r) => r[c])));
  }
  /** Twice the detail makes small text clean even on an ordinary screen. Very large windows get less, to spare the graphics chip. */
  const finest = () => Math.max(ratio, Math.min(2, 3840 / (canvas.clientWidth || 1)));
  function resize(pixels = sharp ? finest() : ratio) {
    width = canvas.clientWidth || 1; height = canvas.clientHeight || 1;
    renderer.setPixelRatio(pixels); renderer.setSize(width, height, false);
    camera.aspect = width / height; camera.fov = width / height < 1 ? 64 : 42;
    // Leave room for the text: it sits on the left on wide screens and at the bottom on phones, where `lens` sets the view.
    phone = width < 900; if (!phone) camera.setViewOffset(width, height, -width * 0.17, 0, width, height);
    plan(); dirty = true;
  }

  let sharp = false, target = 0, now = 0, lift = -1, open = -1, frames = 0, last = 0, slow = 0, running = 0, lost = false, ended = false;
  const v = new THREE.Vector3(), spots = LABELS.map((l) => ({ x: 0, y: 0, shown: 0, end: false, l }));
  function draw(time: number) {
    const t = now, s = time / 1000, evening = step(2.35, 2.95, t), inside = step(1.3, 1.7, t) * (1 - step(5.1, 5.5, t));
    camera.position.set(paths[0](t), paths[1](t), paths[2](t)); camera.rotation.set(paths[4](t), paths[3](t), 0, "YXZ");
    if (phone) { camera.translateZ(lens[3](t)); camera.fov = lens[0](t); camera.setViewOffset(width, height, lens[1](t) * height, lens[2](t) * height, width, height); }
    sky.lerpColors(day.sky, eve.sky, evening); (backdrop.material as THREE.MeshBasicMaterial).color.copy(sky); lawnMat.color.copy(sky); for (const m of tinted) m.color.copy(sky); for (const f of foliage) f.m.color.copy(f.day).lerp(sky, 0.75 * evening); for (const { m, power } of outside) m.envMapIntensity = power * (1 - 0.86 * evening); sun.color.lerpColors(day.sun, eve.sun, evening);
    sun.intensity = 3.3 - 2.65 * evening; fill.intensity = 0.42 - 0.12 * evening + 0.7 * inside * (1 - evening); scene.environmentIntensity = 0.24 - 0.12 * evening + (0.36 - 0.24 * evening) * inside;
    renderer.toneMappingExposure = 0.92 + 0.12 * evening;
    for (const { l, power } of lampLights) l.intensity = power * 0.62 * evening; wallLamp.emissiveIntensity = 0.3 + 3 * evening; for (const g of globes) g.emissiveIntensity = 2.4 * evening; stripMat.opacity = evening; signMat.emissiveIntensity = 0.75 * evening; heat.opacity = 0.35 + 0.6 * evening;
    const up = Math.max(1 - step(0.12, 0.6, t), step(5.05, 5.38, t)), swing = step(1.12, 1.5, t);
    if (up !== lift || swing !== open) { lift = up; open = swing; roof.position.y = up * 7; roofMat.opacity = ceilingMat.opacity = 1 - step(0.15, 0.85, up); roof.visible = up < 0.85; slab.castShadow = up < 0.4; door.rotation.y = swing * 1.75; renderer.shadowMap.needsUpdate = true; }
    (lockLight.material as THREE.MeshBasicMaterial).color.set(swing > 0.02 || t > 1.05 ? 0x5dff9b : 0xff5a4a);
    const seen = near(t, 1); cone.visible = seen > 0; (cone.material as THREE.MeshBasicMaterial).opacity = 0.22 * seen; cone.rotation.y = Math.sin(s * 0.7) * 0.9;
    const wifi = near(t, 2, 0.7); waves.forEach((w, i) => { const k = (s * 0.32 + i / 4) % 1; w.visible = wifi > 0; w.scale.set(0.2 + k * 2.6, 1.6, 0.2 + k * 2.6); w.position.y = AP.y - 0.05 - k * 0.75; (w.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.85 * wifi; });
    if (t > 3.2 && t < 4.75) {
      flameAt.forEach(([x, y, z], i) => { const k = 0.8 + 0.35 * Math.sin(s * 17 + i * 2.4) * Math.sin(s * 11 + i); flames.setMatrixAt(i, m4.makeScale(1, k, 1).setPosition(x, y, z)); }); flames.instanceMatrix.needsUpdate = true;
      for (const o of steam) { const k = (s * 0.16 + o.userData.k) % 1; o.position.set(o.userData.x + Math.sin(k * 5 + o.userData.k * 9) * 0.05, 1.12 + k * 0.85, o.userData.z + 0.05); o.scale.setScalar(0.16 + k * 0.34); o.material.opacity = Math.sin(k * PI) * 0.2; }
    }
    if (t > 4.2 && t < 5.6) {
      for (let i = 0; i < 60; i++) ports.setColorAt(i, hue.set((i * 7919 + Math.floor(s * 5 + i * 0.37)) % 5 < 3 ? 0x7dff9e : i % 9 === 0 ? 0xffb45a : 0x1d3a2c)); ports.instanceColor!.needsUpdate = true;
      rec.visible = s % 1.6 < 1; feedMat.color.setScalar(1 + evening * 1.2);
      if (frames % 3 === 0 || dirty) { const c = cone.visible; cone.visible = false; renderer.setRenderTarget(feed); renderer.render(scene, eye); renderer.setRenderTarget(null); cone.visible = c; }
    }
    const link = step(5.45, 5.95, t); cableMat.opacity = link > 0 ? 0.95 : 0; hubDot.visible = link > 0;
    for (const [i, k] of cables.entries()) { const g = link * 1.25 - i * 0.03, on = Math.min(1, Math.max(0, g)); k.c.visible = on > 0; k.c.geometry.setDrawRange(0, Math.floor((k.count * on) / 6) * 6); k.dot.visible = on >= 1; k.pulse.visible = link >= 1; if (link >= 1) { k.path.getPointAt((s * 0.28 + i * 0.13) % 1, k.pulse.position); (k.pulse.material as THREE.MeshBasicMaterial).opacity = 0.95; } }
    renderer.render(scene, camera);
    for (const p of spots) { v.set(...p.l.at).project(camera); p.x = ((v.x + 1) / 2) * width; p.y = ((1 - v.y) / 2) * height; p.end = p.x > width - 150; p.shown = v.z < 1 && p.x > 8 && p.x < width - 8 && p.y > 40 && p.y < height - 20 ? (p.l.chapter === 6 && width < 700 ? 0 : near(t, p.l.chapter, 0.34)) : 0; }
    onFrame(spots); dirty = false; frames++;
  }
  function loop(time: number) {
    running = requestAnimationFrame(loop);
    const dt = Math.min(100, time - last); last = time;
    now += (target - now) * (1 - Math.exp(-dt / 140)); if (Math.abs(target - now) < 0.0005) now = target;
    // Nothing moves at the till while its text is on screen, so its product screens get one picture at full sharpness.
    const still = now === target && now === READ;
    if (still && sharp && !dirty) return;
    if (still !== sharp) { sharp = still; const r = still ? finest() : ratio; if (r !== renderer.getPixelRatio()) resize(r); }
    draw(time);
    // A slow phone gets fewer pixels, then no more than that: the picture stays smooth.
    if (frames > 20 && !still) { slow = slow * 0.95 + dt * 0.05; if (slow > 30 && ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.75); slow = 16; resize(); } }
  }
  // The graphics chip can take the picture away. The still pictures come back in its place.
  canvas.addEventListener("webglcontextlost", () => { cancelAnimationFrame(running); running = 0; lost = true; onLost?.(); }, { once: true });
  const watcher = new ResizeObserver(() => resize()); watcher.observe(canvas); resize();
  return {
    goTo(t: number, jump = false) { target = Math.min(6, Math.max(0, t)); if (jump) now = target; },
    start() { if (!running && !lost) { last = performance.now(); running = requestAnimationFrame(loop); } },
    stop() { cancelAnimationFrame(running); running = 0; },
    /** Waits for the last pictures, then draws every room once out of sight. The first walk would otherwise stutter while the graphics chip gets each room ready. */
    async prepare(at: () => number, onStep: (part: number) => void) {
      const breathe = () => new Promise((r) => setTimeout(r, 16));   // a frame for the opening screen; timers also run in a hidden tab
      await Promise.all(arriving); if (lost) return;
      // The security camera's picture needs its own set, but only for what that camera sees.
      eye.updateMatrixWorld(); const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse)), filmed: THREE.Object3D[] = [];
      scene.updateMatrixWorld(); scene.traverseVisible((o) => { if (o instanceof THREE.Mesh && (!o.frustumCulled || view.intersectsObject(o))) filmed.push(o); });
      renderer.setRenderTarget(feed); const office = filmed.map((o) => renderer.compileAsync(o, eye, scene)); renderer.setRenderTarget(null);
      await Promise.all([renderer.compileAsync(scene, camera), ...office]); if (lost || ended) return;
      const stops = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6];
      for (const [i, t] of stops.entries()) { await breathe(); if (lost || ended) return; now = target = t; dirty = true; draw(1000 + t * 3000); onStep((i + 1) / stops.length); }
      now = target = at(); dirty = true; draw(1000);
    },
    /** One picture at a fixed moment, for scripts/capture-tour.mjs. */
    pose(t: number, pixels = ratio) { if (renderer.getPixelRatio() !== pixels || canvas.clientWidth !== width) resize(pixels); now = target = t; dirty = true; draw(1000 + t * 3000); return spots.map(({ x, y, shown, end, l }) => ({ chapter: l.chapter, text: l.text, below: l.below, x: x / width, y: y / height, shown, end })); },
    dispose() {
      ended = true; cancelAnimationFrame(running); watcher.disconnect();
      scene.traverse((o) => { const x = o as THREE.Mesh; x.geometry?.dispose(); if (o instanceof THREE.InstancedMesh) o.dispose(); for (const m of [x.material].flat()) if (m) { for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose(); m.dispose(); } });
      sun.shadow.dispose(); feed.dispose(); env.dispose(); outdoors.dispose(); pmrem.dispose(); renderer.dispose();
    },
  };
}
export type Restaurant = ReturnType<typeof createRestaurant>;
