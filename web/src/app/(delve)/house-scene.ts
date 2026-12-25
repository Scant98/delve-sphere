// The 3D house on the home page, built in code after the floor plan in Animations/IMG_6551.MP4.
// Metres. x: right, y: up, z: towards the street. House: x -7..7, z -5..5. `t` is the chapter position (0..6).
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { GroundedSkybox } from "three/addons/objects/GroundedSkybox.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export interface HouseLabel { chapter: number; at: [number, number, number]; text: string; below?: boolean }
export const LABELS: HouseLabel[] = [
  { chapter: 1, at: [1.15, 2.62, 5.35], text: "Dome camera" }, { chapter: 1, at: [0.36, 1.08, 5.12], text: "Smart lock" },
  { chapter: 2, at: [2.4, 2.55, 1.9], text: "Ceiling access point", below: true },
  { chapter: 3, at: [0.65, 1.95, -2.6], text: "Smart bulbs" }, { chapter: 3, at: [1.5, 1.5, -4.5], text: "Light strip" },
  { chapter: 4, at: [-5.9, 1.62, -4.1], text: "PoE switch" }, { chapter: 4, at: [-5.55, 1.02, -4.1], text: "Recorder" }, { chapter: 4, at: [-4.15, 1.62, -4.4], text: "Front door, live" },
  { chapter: 5, at: [-5.6, 1.755, 3.45], text: "Back office" }, { chapter: 5, at: [-4.93, 1.72, 3.24], text: "DELVE POS" }, { chapter: 5, at: [-4.42, 1.33, 3.4], text: "Receipt printer" },
  { chapter: 6, at: [1.1, 2.5, 5.3], text: "Security" }, { chapter: 6, at: [2.4, 2.6, 1.9], text: "Wi-Fi" }, { chapter: 6, at: [0, 2, -2.6], text: "Lighting" }, { chapter: 6, at: [-5.9, 2, -4.3], text: "Network" }, { chapter: 6, at: [-5, 1.5, 3.3], text: "Point of sale" },
];

type V3 = [number, number, number];
/** [t, position, look-at, keepDistance]. The last one marks views of the whole house, which step back on narrow screens. */
const SHOTS: [number, V3, V3, boolean?][] = [
  [0, [13, 8.4, 20], [1.3, 0.7, 1.2], true],
  [0.55, [5.6, 4, 14.4], [0.6, 1.6, 5]],
  [1, [2.7, 1.7, 9.7], [0.55, 1.6, 5]],
  [1.35, [0.25, 1.65, 7.2], [0.05, 1.6, 4]],
  [1.65, [0, 1.65, 5], [0.7, 1.6, 2]],
  [2, [-1.5, 1.6, 4.3], [3.2, 1.7, 0.6]],
  [2.5, [0.4, 1.65, 3], [1.4, 1.5, -2]],
  [3, [1.7, 1.65, 1.5], [0, 1.4, -3.2]],
  [3.4, [-0.9, 1.65, -0.9], [-3.4, 1.55, -1.6]],
  [3.65, [-2.5, 1.65, -1.4], [-5, 1.5, -2.6]],
  [4, [-4.75, 1.5, -0.1], [-4.92, 1.2, -4.6]],
  [4.35, [-4.1, 1.6, -0.5], [-1, 1.6, -0.3]],
  [4.65, [-3.9, 1.65, 0.5], [-4, 1.5, 4]],
  [5, [-5.3, 1.5, 1.72], [-5.39, 1.36, 3.45]],
  [5.2, [-5.3, 3.1, 1.9], [-5.35, 1, 3.4]],
  [5.5, [-6.2, 7, 5.6], [-5.1, 0.8, 3]],
  [6, [-11.5, 17, 17.5], [0.2, 0, 0.4], true],
];

/** Phones: [t, lens in degrees, shift right, shift down (share of the height), steps back in metres]. A close view that matches the first picture, with the room above the text card. */
const PHONE: [number, number, number, number, number][] = [[0, 42, -0.05, 0, 0], [0.55, 46, 0, 0.1, 0], [1, 50, 0, 0.2, 0], [3.4, 50, 0, 0.2, 0], [4, 58, 0, 0.2, 0], [4.65, 59, 0, 0.2, 0], [5, 59, 0, 0.2, 0.72], [5.35, 58, 0, 0.2, 0], [6, 52, 0, 0.17, 0]];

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

/** The model file is stored gzipped, because servers do not compress binary files themselves. */
async function unpack(url: string) {
  const answer = await fetch(url); if (!answer.ok || !answer.body) throw new Error(`${url}: ${answer.status}`);
  return new Response(answer.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
/** The models, surfaces and garden photograph. Sources and licences: public/delve/house/credits.txt. */
export async function loadKit() {
  const at = "/delve/house/", textures = new THREE.TextureLoader();
  const surface = async (name: string, colour = true) => { const tx = await textures.loadAsync(`${at}${name}.webp`); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; if (colour) tx.colorSpace = THREE.SRGBColorSpace; return tx; };
  const [models, garden, floor, oak, deck, pavers, plaster, lawn] = await Promise.all([unpack(`${at}kit.glb.gz`).then((data) => new GLTFLoader().parseAsync(data, at)), surface("garden"), surface("laminate_floor_02_diff"), surface("oak_veneer_01_diff"), surface("wood_floor_deck_diff"), surface("concrete_pavers_02_diff"), surface("painted_plaster_wall_nor", false), surface("lawn")]);
  return { models: models.scene, garden, floor, oak, deck, pavers, plaster, lawn };
}
export type Kit = Awaited<ReturnType<typeof loadKit>>;

export function createHouse(canvas: HTMLCanvasElement, kit: Kit, onFrame: (labels: { x: number; y: number; shown: number; end: boolean }[]) => void, onLost?: () => void, sharpness = Math.min(window.devicePixelRatio || 1, 1.75)) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(42, 1, 0.05, 140);
  const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromScene(new RoomEnvironment(), 0.04);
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
  const picture = (src: string) => { const tx = loader.load(src, () => { dirty = true; }); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = maxAniso; return tx; };
  let dirty = true;

  // ---------- materials ----------
  const mat = (color: number, roughness = 0.8, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
  const M = {
    wall: new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: 0.92, normalMap: kit.plaster, normalScale: new THREE.Vector2(0.5, 0.5) }), floor: new THREE.MeshStandardMaterial({ map: kit.floor, roughness: 0.5 }), tile: mat(0xd9dcd7, 0.45), trim: mat(0x25332f, 0.55), wood: new THREE.MeshStandardMaterial({ map: kit.oak, roughness: 0.55 }), deck: openAir(new THREE.MeshStandardMaterial({ map: kit.deck, roughness: 0.7 })), goods: new THREE.MeshStandardMaterial({ map: packets(), roughness: 0.55 }), pale: mat(0xfdfdfb, 0.5),
    cloth: mat(0x8d9c96, 0.95), green: mat(0x1f5a49, 0.9), leaf: mat(0x5b7f4c, 0.95), black: mat(0x101314, 0.42), metal: mat(0xaab2b3, 0.35, 0.8), paving: openAir(new THREE.MeshStandardMaterial({ map: kit.pavers, roughness: 0.9 })), roof: openAir(mat(0x2a3a36, 0.7)), screen: mat(0x0b0d0e, 0.95), amber: mat(0xc98a3b, 0.85), clay: mat(0xb5573d, 0.85),
  };
  type Mat = keyof typeof M;
  // Soft shade where walls, floor and ceiling meet, worked out from the wall positions: [x, z, half width, half depth].
  const WALLS = [[0, 5, 7.08, 0.08], [0, -5, 7.08, 0.08], [-7, 0, 0.08, 5], [7, 0, 0.08, 5], [-2.5, 0, 0.08, 5], [-4.75, 0.5, 2.25, 0.08], [2.5, -2.75, 0.08, 2.25], [4.75, -0.5, 2.25, 0.08]];
  const cornered = (m: THREE.MeshStandardMaterial) => { m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt; varying vec3 vUpN;").replace("#include <project_vertex>", "#include <project_vertex>\nvAt = (modelMatrix * vec4(transformed, 1.)).xyz; vUpN = mat3(modelMatrix) * normal;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vAt; varying vec3 vUpN;
      float side(vec4 w) { vec2 d = abs(vAt.xz - w.xy) - w.zw; if (max(d.x, d.y) < .012) return 1.; return 1. - .3 * exp(-length(max(d, 0.)) / .3); }`)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
      if (abs(vAt.x) < 6.99 && abs(vAt.z) < 4.99) { float k = 1.; ${WALLS.map((w) => `k *= side(vec4(${w.map((n) => n.toFixed(3)).join()}));`).join(" ")} if (abs(vUpN.y) < .5) k *= (1. - .3 * exp(-max(vAt.y, 0.) / .22)) * (1. - .22 * exp(-max(2.7 - vAt.y, 0.) / .3)); reflectedLight.indirectDiffuse *= k; reflectedLight.directDiffuse *= mix(1., k, .7); }`);
  }; return m; };
  cornered(M.wall); cornered(M.floor);
  for (const tx of [kit.floor, kit.oak, kit.deck, kit.pavers, kit.lawn]) tx.anisotropy = maxAniso;
  /** Metres covered by one repeat of the picture, so planks and pavers are the right size on every part. */
  const SPAN: Partial<Record<Mat, number>> = { floor: 2.2, wood: 1.1, deck: 1.8, paving: 2.4, wall: 2 };
  const parts = new Map<Mat, THREE.BufferGeometry[]>();
  const add = (m: Mat, g: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, rx = 0) => {
    const f = g.index ? g.toNonIndexed() : g; f.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0)).setPosition(x, y, z));
    const span = SPAN[m]; if (span) { const p = f.attributes.position, n = f.attributes.normal, uv = f.attributes.uv; for (let i = 0; i < p.count; i++) { const a = Math.abs(n.getX(i)), b = Math.abs(n.getY(i)), c = Math.abs(n.getZ(i)); uv.setXY(i, (a > b && a > c ? p.getZ(i) : p.getX(i)) / span, (b >= a && b >= c ? p.getZ(i) : p.getY(i)) / span); } }
    parts.set(m, [...(parts.get(m) ?? []), f]);
  };
  const box = (m: Mat, w: number, h: number, d: number, x: number, y: number, z: number, ry = 0) => add(m, new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, ry);
  const soft = (m: Mat, w: number, h: number, d: number, x: number, y: number, z: number, r = 0.06, ry = 0) => add(m, new RoundedBoxGeometry(w, h, d, 3, Math.min(r, Math.min(w, h, d) * 0.49)), x, y + h / 2, z, ry);
  const rod = (m: Mat, r: number, h: number, x: number, y: number, z: number, r2 = r) => add(m, new THREE.CylinderGeometry(r2, r, h, 20), x, y + h / 2, z);

  /** Sixteen made-up packets for the shop shelves. */
  function packets() {
    const c = document.createElement("canvas"); c.width = c.height = 1024; const x = c.getContext("2d")!; x.textAlign = "center";
    const names = ["RICE", "TEA", "SUGAR", "SOAP", "FLOUR", "SALT", "COFFEE", "MILK", "BEANS", "JUICE", "OIL", "HONEY", "PASTA", "OATS", "SPICE", "COCOA"], inks = ["#b8392c", "#1f6b4c", "#1d4f8f", "#d8952a", "#6b3f8a", "#177b86", "#5a3a22", "#c4552e"];
    names.forEach((name, i) => { const X = (i % 4) * 256, Y = Math.floor(i / 4) * 256, ink = inks[(i * 3) % 8], pale = i % 3 === 1;
      x.fillStyle = pale ? "#f4efe2" : ink; x.fillRect(X, Y, 256, 256); x.fillStyle = pale ? ink : "#f6f1e4"; x.fillRect(X, Y + 62, 256, 78); x.beginPath(); x.arc(X + 128, Y + 190, 34, 0, 7); x.fill(); x.fillStyle = pale ? "#f6f1e4" : ink; x.font = "bold 50px sans-serif"; x.fillText(name, X + 128, Y + 119, 220); x.fillStyle = "#00000022"; x.fillRect(X, Y, 256, 10); x.fillRect(X, Y + 246, 256, 10); });
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = maxAniso; return tx;
  }
  function paper() {
    const c = document.createElement("canvas"); c.width = 128; c.height = 256; const x = c.getContext("2d")!; x.fillStyle = "#fbfaf4"; x.fillRect(0, 0, 128, 256); x.fillStyle = "#222";
    x.fillRect(38, 18, 52, 9); for (let i = 0; i < 7; i++) { x.fillRect(12, 48 + i * 20, 46 + ((i * 13) % 24), 5); x.fillRect(90, 48 + i * 20, 26, 5); } x.fillRect(12, 200, 34, 10); x.fillRect(78, 200, 38, 10); x.fillRect(12, 190, 104, 2);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx;
  }

  /** A copy of a model from the kit. */
  const put = (name: string, x: number, y: number, z: number, ry = 0, size = 1) => { const o = kit.models.getObjectByName(name)!.clone(); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(size); scene.add(o); return o; };
  const PI = Math.PI;

  // ---------- building ----------
  const H = 2.7;
  /** A wall from a to b with holes [from, to, bottom, top]. */
  function wall(axis: "x" | "z", at: number, a: number, b: number, holes: [number, number, number, number][] = []) {
    const piece = (p: number, q: number, y0: number, y1: number) => { if (q - p < 0.001 || y1 - y0 < 0.001) return; if (axis === "x") box("wall", q - p, y1 - y0, 0.16, (p + q) / 2, y0, at); else box("wall", 0.16, y1 - y0, q - p, at, y0, (p + q) / 2); };
    let from = a;
    for (const [p, q, y0, y1] of holes) { piece(from, p, 0, H); piece(p, q, 0, y0); piece(p, q, y1, H); from = q; }
    piece(from, b, 0, H);
  }
  wall("x", 5, -7.08, 7.08, [[-6.3, -3.3, 0.5, 2.3], [-0.5, 0.5, 0, 2.2], [2.8, 6.2, 0.5, 2.3]]);
  wall("x", -5, -7.08, 7.08, [[-0.9, 0.9, 1.15, 2.1], [3.6, 6, 0.9, 2.2]]);
  wall("z", -7, -5, 5); wall("z", 7, -5, 5, [[0.7, 3.7, 0, 2.2]]);
  wall("z", -2.5, -5, 5, [[-1.95, -0.85, 0, 2.2], [2.2, 3.2, 0, 2.2]]);
  wall("x", 0.5, -7, -2.5, [[-4.5, -3.3, 0, 2.2]]);
  wall("z", 2.5, -5, -0.5, [[-2.2, -1.2, 0, 2.2]]); wall("x", -0.5, 2.5, 7);
  box("floor", 14, 0.1, 10, 0, -0.1, 0); box("trim", 14.5, 0.16, 10.5, 0, -0.27, 0);
  // window and door frames
  const frame = (axis: "x" | "z", at: number, a: number, b: number, y0: number, y1: number, bars = 1) => {
    const p = (w: number, h: number, u: number, y: number) => axis === "x" ? box("trim", w, h, 0.2, u, y, at) : box("trim", 0.2, h, w, at, y, u);
    p(b - a, 0.05, (a + b) / 2, y1 - 0.05); if (y0 > 0) p(b - a, 0.05, (a + b) / 2, y0);
    for (let i = 0; i <= bars + 1; i++) p(0.05, y1 - y0, a + 0.025 + ((b - a - 0.05) * i) / (bars + 1), y0);
  };
  frame("x", 5, -6.3, -3.3, 0.5, 2.3, 2); frame("x", 5, 2.8, 6.2, 0.5, 2.3, 2); frame("x", -5, -0.9, 0.9, 1.15, 2.1); frame("x", -5, 3.6, 6, 0.9, 2.2); frame("z", 7, 0.7, 3.7, 0, 2.2, 2); frame("x", 5, -0.5, 0.5, 0, 2.2, 0);
  box("trim", 2.6, 0.1, 1.3, 0.3, 2.62, 5.65);   // canopy over the door

  // living room
  soft("green", 5, 0.02, 3.2, 4.3, 0, 1.6, 0.01); put("sofa", 4.3, 0, 2.85, PI, 1.2); put("armchair", 6.05, 0, 1.2, -PI / 2 - 0.25); put("coffee", 4.3, 0, 1.4, PI / 2); put("cabinet", 4.6, 0, -0.13);
  box("metal", 0.32, 0.012, 0.22, 4.25, 0.39, 1.42); box("metal", 0.32, 0.21, 0.008, 4.25, 0.4, 1.54);   // laptop
  box("screen", 1.9, 1.08, 0.05, 4.6, 0.95, -0.39);
  const plant = (x: number, z: number, s = 1, y = 0) => put("pot", x, y, z, x * 7 + z * 3, s);
  plant(6.5, 0, 1.3); plant(-2.05, 4.5, 1.2); plant(2, -0.2, 1.1); plant(6.5, 4.4, 1.1);
  // kitchen
  box("trim", 4.7, 0.1, 0.52, 0, 0, -4.62); box("pale", 4.7, 0.78, 0.56, 0, 0.1, -4.63); box("pale", 1.35, 0.7, 0.32, -1.62, 1.55, -4.76); box("pale", 1.35, 0.7, 0.32, 1.65, 1.55, -4.76); box("black", 0.62, 0.012, 0.44, 1.45, 0.94, -4.6); box("metal", 0.5, 0.012, 0.4, 0, 0.94, -4.6); rod("metal", 0.015, 0.28, 0, 0.94, -4.8); box("tile", 4.7, 0.2, 0.02, 0, 0.94, -4.91);
  soft("trim", 4.74, 0.04, 0.64, 0, 0.9, -4.6, 0.01); for (let i = 0; i < 6; i++) { const x = -1.955 + i * 0.782; soft("pale", 0.765, 0.76, 0.02, x, 0.115, -4.34, 0.006); box("metal", 0.26, 0.012, 0.02, x, 0.81, -4.32); } for (const c of [-1.62, 1.65]) for (const d of [-0.338, 0.338]) { soft("pale", 0.66, 0.68, 0.02, c + d, 1.56, -4.59, 0.006); box("metal", 0.012, 0.18, 0.02, c + d * 0.22, 1.62, -4.57); }
  box("wood", 2.2, 0.8, 0.72, 0, 0.07, -2.62); box("trim", 2.1, 0.07, 0.62, 0, 0, -2.62); for (const x of [-0.55, 0, 0.55]) box("trim", 0.008, 0.8, 0.005, x, 0.07, -2.258); soft("pale", 2.4, 0.05, 0.95, 0, 0.87, -2.6, 0.012); for (const x of [-0.7, 0, 0.7]) put("stool", x, 0, -1.82, x * 2, 0.8);
  put("bowl", 0.35, 0.92, -2.6, 0.5, 1.15); for (const [x, y, z] of [[0.3, 0.95, -2.62], [0.39, 0.95, -2.64], [0.36, 0.95, -2.54], [0.34, 1.01, -2.6]]) put("apple", x, y, z, x * 40, 0.95);
  // bedroom
  soft("wood", 1.9, 0.28, 2.1, 4.8, 0.05, -3.7, 0.04); soft("pale", 1.8, 0.24, 2, 4.8, 0.3, -3.66, 0.09); soft("green", 1.84, 0.1, 1.2, 4.8, 0.48, -3.2, 0.05); soft("pale", 0.7, 0.14, 0.4, 4.35, 0.52, -4.35, 0.06); soft("pale", 0.7, 0.14, 0.4, 5.25, 0.52, -4.35, 0.06); soft("wood", 0.5, 0.45, 0.4, 6.2, 0, -4.6, 0.03); soft("wood", 0.6, 2.1, 1.5, 2.95, 0, -4.1, 0.02);
  // office with the network cabinet
  box("trim", 0.86, 0.06, 0.8, -5.9, 0, -4.5); box("trim", 0.86, 0.05, 0.8, -5.9, 2, -4.5); for (const [x, z] of [[-6.3, -4.86], [-5.5, -4.86], [-6.3, -4.14], [-5.5, -4.14]]) box("trim", 0.05, 2, 0.05, x, 0, z); box("black", 0.8, 2, 0.02, -5.9, 0, -4.88);
  for (const y of [0.5, 0.86, 1.18, 1.42, 1.66]) box("metal", 0.76, 0.012, 0.66, -5.9, y, -4.5);
  box("black", 0.74, 0.15, 0.6, -5.9, 1.45, -4.45); box("pale", 0.74, 0.1, 0.6, -5.9, 1.2, -4.45); box("black", 0.74, 0.22, 0.6, -5.9, 0.89, -4.45); box("metal", 0.74, 0.28, 0.6, -5.9, 0.52, -4.45);
  soft("wood", 1.9, 0.06, 0.8, -4.05, 0.72, -4.45, 0.02); box("trim", 0.06, 0.72, 0.7, -4.9, 0, -4.45); box("trim", 0.06, 0.72, 0.7, -3.2, 0, -4.45); box("black", 1.12, 0.72, 0.04, -4.15, 0.98, -4.6); rod("trim", 0.03, 0.2, -4.15, 0.78, -4.62); box("trim", 0.45, 0.02, 0.15, -4.15, 0.78, -4.2);
  put("lounge", -3.55, 0, -3.35, PI - 0.5, 0.95);
  // sideboard, prints and plants on the walls the camera passes
  put("cabinet", -6.66, 0, -1.9, PI / 2, 0.95); plant(-6.65, -1.05, 0.6, 0.645); for (let i = 0; i < 6; i++) box((["green", "amber", "pale", "clay", "cloth", "green"] as const)[i], 0.2, 0.24 + (i % 3) * 0.03, 0.05, -6.68, 0.645, -2.7 + i * 0.06);
  for (const [z, m] of [[-2.35, "green"], [-1.65, "amber"]] as const) { box("trim", 0.03, 0.8, 0.58, -6.9, 1.4, z); box("pale", 0.02, 0.74, 0.52, -6.88, 1.43, z); box(m, 0.02, 0.4, 0.34, -6.872, 1.6, z); }
  box("trim", 0.03, 0.62, 0.62, -2.6, 1.35, -0.2); box("pale", 0.02, 0.56, 0.56, -2.62, 1.38, -0.2); box("clay", 0.02, 0.3, 0.3, -2.628, 1.51, -0.2);
  // shop: counter, till, shelves with goods
  soft("wood", 2.9, 0.92, 0.6, -5.1, 0, 3.5, 0.02); soft("pale", 3.05, 0.05, 0.75, -5.1, 0.92, 3.5, 0.02);
  soft("black", 1.02, 0.65, 0.035, -5.5, 1.1, 3.52, 0.012); rod("trim", 0.03, 0.18, -5.5, 0.96, 3.56); box("trim", 0.34, 0.015, 0.22, -5.5, 0.97, 3.54);
  soft("black", 0.262, 0.57, 0.02, -4.93, 1, 3.26, 0.01); box("trim", 0.17, 0.05, 0.16, -4.93, 0.97, 3.3);
  soft("black", 0.2, 0.17, 0.24, -4.42, 0.97, 3.45, 0.03); soft("trim", 0.09, 0.05, 0.17, -5.93, 0.97, 3.36, 0.02);
  const packet = (g: THREE.BufferGeometry, i: number, x: number, y: number, z: number, ry = 0) => { const f = g.index ? g.toNonIndexed() : g, uv = f.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i % 4) + 0.02 + uv.getX(k) * 0.96) / 4, (3 - (Math.floor(i / 4) % 4) + 0.02 + uv.getY(k) * 0.96) / 4); add("goods", f, x, y, z, ry); };
  const shelf = (x: number, z: number, along: "x" | "z", len: number) => { for (let r = 0; r < 5; r++) { const y = 0.25 + r * 0.45; if (along === "z") box("wood", 0.36, 0.03, len, x, y, z); else box("wood", len, 0.03, 0.36, x, y, z);
    for (let i = 0; i < Math.floor(len / 0.15); i++) { const kind = Math.floor(i / 3 + r * 5) % 16, h = 0.17 + ((kind * 7) % 5) * 0.035, o = -len / 2 + 0.09 + i * 0.15; if ((i + r * 3) % 13 === 12) continue; for (const back of [0.09, -0.06]) { const j = back + ((i * 5 + r) % 3) * 0.008; packet(kind % 4 === 1 ? new THREE.CylinderGeometry(0.058, 0.058, h, 18).rotateY(PI) : new THREE.BoxGeometry(0.135, h, 0.11), kind, along === "z" ? x + j * (x < -5 ? 1 : -1) : x + o, y + 0.03 + h / 2, along === "z" ? z + o : z + j, along === "z" ? (x < -5 ? PI / 2 : -PI / 2) : 0); } } } };
  shelf(-6.72, 2.4, "z", 3.2); shelf(-5.7, 0.78, "x", 2.2); shelf(-2.78, 4.1, "z", 1.5);

  // outside
  const LAWN = 40, lawnMat = new THREE.MeshBasicMaterial({ map: kit.lawn, toneMapped: false, transparent: true, depthWrite: false }), lawnGeo = new THREE.RingGeometry(0.01, LAWN, 64, 16).rotateX(-PI / 2);
  { const p = lawnGeo.attributes.position, c: number[] = []; for (let i = 0; i < p.count; i++) { lawnGeo.attributes.uv.setXY(i, p.getX(i) / 3.1, p.getZ(i) / 3.1); c.push(1, 1, 1, 1 - step(LAWN * 0.45, LAWN, Math.hypot(p.getX(i), p.getZ(i)))); } lawnGeo.setAttribute("color", new THREE.Float32BufferAttribute(c, 4)); lawnMat.vertexColors = true; }
  const lawn = new THREE.Mesh(lawnGeo, lawnMat); lawn.position.y = GROUND + 0.01; scene.add(lawn);
  const shade = new THREE.Mesh(new THREE.CircleGeometry(24, 48).rotateX(-PI / 2), new THREE.ShadowMaterial({ opacity: 0.5, color: 0x0b1a08 })); shade.position.y = GROUND + 0.02; shade.receiveShadow = true; shade.renderOrder = 1; scene.add(shade);
  box("paving", 1.8, 0.05, 9, 0, -0.27, 9.6); box("paving", 4.2, 0.05, 9.4, 5, -0.27, 9.9); box("paving", 4.6, 0.05, 3, -4.8, -0.27, 6.7); box("paving", 1.8, 0.14, 1.1, 0, -0.27, 5.7);
  for (const [w, d, x, z] of [[0.1, 9, -0.95, 9.6], [0.1, 9, 0.95, 9.6], [0.1, 9.4, 2.85, 9.9], [0.1, 9.4, 7.15, 9.9]]) box("paving", w, 0.09, d, x, -0.27, z);   // kerbs
  box("deck", 3.6, 0.12, 4.8, 8.9, -0.2, 2.2); put("patio", 9, -0.08, 2.2, 0.35, 1.1); plant(10.3, 0.2, 1.3, -0.08); plant(10.3, 4.2, 1.3, -0.08);
  put("car", 5, -0.22, 9.6);
  for (const [x, z, a, k] of [[-13, -4, 0.4, 0.3], [13.5, -7, 2.1, 0.32], [3, -12.5, 4, 0.31], [-6, -13, 5.2, 0.35], [-14, 9, 1.2, 0.26]]) put("tree", x, GROUND, z, a, k);
  for (let i = 0; i < 9; i++) put("bed", 1.35 + i * 0.55, GROUND, 5.42 + (i % 2) * 0.12, i * 2.3, 1.15 + (i % 3) * 0.12);
  for (let i = 0; i < 4; i++) put("bed", -2.6 + i * 0.42, GROUND, 5.42 + (i % 2) * 0.1, i * 1.9, 1.05 + (i % 3) * 0.12);
  // grass blades beside the path, where the camera comes close
  { const blade = new THREE.BufferGeometry(), p: number[] = [], c: number[] = []; for (let i = 0; i < 6; i++) { const a = i * 1.05, r = 0.02 + (i % 3) * 0.012, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.05 + (i % 3) * 0.018, w = 0.005; p.push(x - w, 0, z, x + w, 0, z, x + Math.cos(a) * 0.03, h, z + Math.sin(a) * 0.03); c.push(0.2, 0.32, 0.09, 0.2, 0.32, 0.09, 0.5, 0.66, 0.26); }
    blade.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); blade.setAttribute("color", new THREE.Float32BufferAttribute(c.map((v) => v ** 1.6), 3)); let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, m = new THREE.Matrix4(), N = 9000, tufts = new THREE.InstancedMesh(blade, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false }), N); let n = 0;
    while (n < N) { const x = -7 + rnd() * 9.8, z = 5.2 + rnd() * 9; if (Math.abs(x) < 1.02 || (x < -2.45 && z < 8.25)) continue; const k = 0.7 + rnd() * 0.8; tufts.setMatrixAt(n++, m.makeRotationY(rnd() * 6.3).scale(new THREE.Vector3(k, k, k)).setPosition(x, GROUND, z)); }
    scene.add(tufts); tinted.push(tufts.material as THREE.MeshBasicMaterial); }

  for (const [m, list] of parts) { const mesh = new THREE.Mesh(mergeGeometries(list), M[m]); mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); list.forEach((g) => g.dispose()); }
  kit.models.traverse((o) => { const x = o as THREE.Mesh; if (x.isMesh) prepare(x.material as THREE.MeshStandardMaterial); });
  scene.traverse((o) => { const x = o as THREE.Mesh; if (!x.isMesh || !(x.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return; x.receiveShadow = true; x.castShadow = !(x.material as THREE.Material).transparent; });
  /** Small corrections to the models' own materials. */
  function prepare(m: THREE.MeshStandardMaterial) {
    if (m.map) m.map.anisotropy = maxAniso; const n = m.name;
    if (/leaves|anthurium/.test(n)) { m.alphaTest = 0.38; m.alphaToCoverage = true; m.side = THREE.DoubleSide; m.roughness = 0.95; m.metalness = 0; m.metalnessMap = m.roughnessMap = null; }
    if (/tree_leaves/.test(n)) { m.color.setRGB(1.2, 1.4, 0.8); foliage.push({ m, day: m.color.clone() }); }
    if (/leaves|anthurium/.test(n)) m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <alphatest_fragment>", "vec2 texel = vMapUv * vec2(textureSize(map, 0)); float far = max(0., .5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel))))); diffuseColor.a = min(1., diffuseColor.a * (1. + far * .55));\n#include <alphatest_fragment>"); };   // leaves keep their fullness far away
    if (/jacaranda|anthurium|patio|outdoor/.test(n)) openAir(m, 0.9);
    if (/Rim|Brake$|Disc|Interior|Hardware|Mirror|Dashboard/.test(n)) m.emissive.set(0);
    if (/^Glass/.test(n)) { m.color.set(0x0b1412); m.transparent = true; m.opacity = 0.72; m.roughness = 0.03; openAir(m, 1.4); }
    else if (/Paint 1/.test(n)) { m.color.set(0x0f4a44); m.metalness = 0.55; m.roughness = 0.24; openAir(m, 1.5); } else if (/Paint 2/.test(n)) { m.color.set(0x0b0f0f); m.metalness = 0.4; m.roughness = 0.25; openAir(m, 1.3); }
    else if (/Rim1/.test(n)) { m.color.set(0x9aa2a4); m.metalness = 0.95; m.roughness = 0.3; openAir(m); } else if (/^Rim2/.test(n)) { m.color.set(0x34393b); m.metalness = 0.8; m.roughness = 0.4; openAir(m, 0.7); } else if (/^Disc/.test(n)) { m.color.set(0x26292a); m.metalness = 0.6; m.roughness = 0.6; openAir(m, 0.6); } else if (/Interior|Tire|Rim|Mirror|Mechanical|Hardware|Brake$|Disc/.test(n) || n === "") { if (/Carmine/.test(n)) m.color.set(0x4a3527); if (/Tireside/.test(n)) { m.color.set(0x121314); m.roughness = 0.8; } openAir(m); }
    else if (/Headlight/.test(n)) { m.color.set(0xffffff); m.emissive.set(0xe8f2ff); m.emissiveIntensity = 0.7; } else if (/Brakelight/.test(n)) { m.color.set(0x7a0c0c); m.emissive.set(0xff2a1a); m.emissiveIntensity = 0.35; }
    else if (/GlamVelvetSofa_fabric/.test(n)) m.color.set(0x2c5f52);
  }

  // soft contact shade under furniture and the car: [x, z, width, depth, height]
  { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d")!; x.filter = "blur(13px)"; x.fillStyle = "#000"; x.fillRect(28, 28, 72, 72); const under = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.62, depthWrite: false, toneMapped: false });
    for (const [a, b, w, d, y] of [[4.3, 2.95, 2.7, 1.15, 0.026], [6.05, 1.2, 0.95, 1, 0.026], [4.3, 1.4, 1.3, 0.7, 0.026], [4.6, -0.12, 2.5, 0.6, 0.006], [0, -2.6, 2.4, 0.95, 0.006], [0, -4.5, 4.8, 0.9, 0.006], [-6.6, -1.9, 0.65, 2.4, 0.006], [-5.9, -4.45, 0.95, 0.95, 0.006], [-4.05, -4.4, 2, 0.9, 0.006], [-3.55, -3.35, 0.9, 0.9, 0.006], [-5.1, 3.5, 3.1, 0.85, 0.006], [-6.7, 2.4, 0.6, 3.3, 0.006], [-5.7, 0.8, 2.3, 0.6, 0.006], [4.8, -3.7, 2.1, 2.3, 0.006], [6.5, 0, 0.6, 0.6, 0.006], [2, -0.2, 0.55, 0.55, 0.006], [-2.05, 4.5, 0.55, 0.55, 0.006], [5, 9.6, 2.3, 5, -0.205], [9, 2.2, 1.5, 2, -0.07]]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.6, d * 1.6).rotateX(-PI / 2), under); o.position.set(a, y, b); o.renderOrder = 2; scene.add(o); } }

  // ---------- moving and glowing things ----------
  const glow = (color: number, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false });
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = scene) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); parent.add(o); return o; };
  const glass = openAir(new THREE.MeshStandardMaterial({ color: 0xbfe0dc, transparent: true, opacity: 0.2, roughness: 0.03, depthWrite: false }), 2);
  mesh(new THREE.PlaneGeometry(3, 1.8), glass, -4.8, 1.4, 5); mesh(new THREE.PlaneGeometry(3.4, 1.8), glass, 4.5, 1.4, 5); mesh(new THREE.PlaneGeometry(2.4, 1.3), glass, 4.8, 1.55, -5);

  // roof: lifts away for the two overviews
  const roofMat = M.roof, ceilingMat = cornered(mat(0xf1efe8, 0.95)), roof = new THREE.Group();
  roofMat.transparent = ceilingMat.transparent = true;
  const slab = mesh(new THREE.BoxGeometry(15, 0.24, 11), roofMat, 0, H + 0.17, 0, roof), ceiling = mesh(new THREE.BoxGeometry(14, 0.04, 10), ceilingMat, 0, H + 0.025, 0, roof); slab.castShadow = true; ceiling.receiveShadow = true; scene.add(roof);

  const wallLamp = new THREE.MeshStandardMaterial({ color: 0xfff4e0, emissive: 0xffc873, emissiveIntensity: 0 });
  // front door with its lock
  const door = new THREE.Group(); door.position.set(-0.46, 0, 5); scene.add(door);
  const leaf = mesh(new THREE.BoxGeometry(0.92, 2.14, 0.06), M.green, 0.46, 1.08, 0, door); leaf.castShadow = leaf.receiveShadow = true;
  for (const y of [0.45, 0.88, 1.31, 1.74]) mesh(new THREE.BoxGeometry(0.92, 0.012, 0.004), M.trim, 0.46, y, 0.031, door);
  for (const [x, z] of [[-0.85, 5.14], [6.62, 5.14], [-2.9, 5.14]]) { mesh(new THREE.BoxGeometry(0.1, 0.26, 0.1), M.black, x, 1.85, z); mesh(new THREE.BoxGeometry(0.07, 0.012, 0.07), wallLamp, x, 1.716, z); mesh(new THREE.BoxGeometry(0.07, 0.012, 0.07), wallLamp, x, 1.984, z); }
  mesh(new RoundedBoxGeometry(0.09, 0.3, 0.05, 3, 0.02), M.black, 0.82, 1.08, 0.05, door); mesh(new RoundedBoxGeometry(0.17, 0.035, 0.035, 2, 0.015), M.metal, 0.75, 1.0, 0.1, door);
  const lockLight = mesh(new THREE.CircleGeometry(0.02, 20), glow(0xff5a4a), 0.82, 1.17, 0.077, door);
  mesh(new RoundedBoxGeometry(0.09, 0.2, 0.04, 3, 0.02), M.black, 0.72, 1.3, 5.1); mesh(new THREE.RingGeometry(0.018, 0.028, 24), glow(0x7fd6ff), 0.72, 1.25, 5.123);   // doorbell
  // dome camera and what it sees
  const cam = new THREE.Group(); cam.position.set(1.15, 2.6, 5.45); scene.add(cam);
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.07, 32), M.pale, 0, -0.02, 0, cam); mesh(new THREE.SphereGeometry(0.115, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0c1112, roughness: 0.08, metalness: 0.5 }), 0, -0.05, 0, cam);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(1.15, 2.9, 40, 1, true).translate(0, -1.45, 0).rotateX(-0.5), Object.assign(glow(SIGNAL, 0), { side: THREE.DoubleSide })); cone.position.set(0, -0.12, 0); cam.add(cone);
  // access point and its waves
  const AP = new THREE.Vector3(2.4, 2.62, 1.9);
  mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.05, 40), M.pale, AP.x, AP.y + 0.03, AP.z); mesh(new THREE.TorusGeometry(0.1, 0.008, 8, 40).rotateX(Math.PI / 2), glow(0x5fd0ff), AP.x, AP.y, AP.z);
  const waves = [0, 1, 2, 3].map(() => mesh(new THREE.TorusGeometry(1, 0.006, 6, 90).rotateX(Math.PI / 2), glow(SIGNAL, 0), AP.x, AP.y, AP.z));
  // lamps
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffc873, emissiveIntensity: 0 }), stripMat = glow(0xffc873, 0);
  const globes: THREE.MeshStandardMaterial[] = [];
  for (const x of [-0.65, 0, 0.65]) put("pendant", x, 1.53, -2.6, x).traverse((o) => { const g = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (g && /glass|globe/.test(g.name)) { g.emissive.set(0xffc873); g.emissiveIntensity = 0; if (!globes.includes(g)) globes.push(g); } });
  mesh(new THREE.BoxGeometry(1.3, 0.015, 0.02), stripMat, -1.62, 1.54, -4.6); mesh(new THREE.BoxGeometry(1.3, 0.015, 0.02), stripMat, 1.65, 1.54, -4.6);
  rodLamp(6.35, 2.9); function rodLamp(x: number, z: number) { mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.5, 8), M.trim, x, 0.75, z); mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.28, 28, 1, true), Object.assign(bulbMat.clone(), { side: THREE.DoubleSide, color: new THREE.Color(0xf7ecd6) }), x, 1.6, z); }
  const lampLights = ([[0, 1.7, -2.6, 7], [0, 1.45, -4.1, 2], [4.8, 1.9, 2.2, 8], [-5, 2.2, 2.4, 8], [-4.8, 2.2, -2.2, 7], [4.8, 1.9, -3, 5], [0.2, 2.3, 6.1, 5]] as const).map(([x, y, z, power]) => { const l = new THREE.PointLight(0xffc98a, 0, 8, 1.8); l.position.set(x, y, z); scene.add(l); return { l, power }; });
  // switch ports and lights
  const portGeo = new THREE.BoxGeometry(0.019, 0.018, 0.005), ports = new THREE.InstancedMesh(portGeo, glow(0xffffff), 60), m4 = new THREE.Matrix4(), hue = new THREE.Color();
  for (let i = 0; i < 48; i++) ports.setMatrixAt(i, m4.makeTranslation(-6.2 + (i % 24) * 0.0255, 1.505 + Math.floor(i / 24) * 0.036, -4.147)); for (let i = 48; i < 60; i++) ports.setMatrixAt(i, m4.makeTranslation(-6.2 + (i - 48) * 0.03, 1.06, -4.147));
  scene.add(ports);
  // screens
  /** Product screens are read, not just seen: sample them a little sharper than the graphics chip would. */
  const crisp = (o: THREE.Mesh) => { (o.material as THREE.Material).onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace("#include <map_fragment>", "diffuseColor *= texture2D( map, vMapUv, -0.7 );"); }; };
  const screen = (tx: THREE.Texture, w: number, h: number, x: number, y: number, z: number, ry: number) => { const o = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), x, y, z); o.rotation.y = ry; return o; };
  crisp(screen(picture("/site/bo-shop.webp"), 0.984, 0.615, -5.5, 1.425, 3.501, Math.PI)); crisp(screen(picture("/site/pos-shop.webp"), 0.243, 0.54, -4.93, 1.285, 3.249, Math.PI));
  const receipt = screen(paper(), 0.1, 0.2, -4.42, 1.22, 3.4, Math.PI); receipt.rotation.x = 0.25;
  const logo = screen(picture("/site/logo-light.png"), 0.9, 0.135, 4.6, 1.49, -0.36, 0); (logo.material as THREE.MeshBasicMaterial).transparent = true;
  const feed = new THREE.WebGLRenderTarget(640, 400, { type: THREE.HalfFloatType }), eye = new THREE.PerspectiveCamera(74, 1.6, 0.1, 80); eye.position.set(1.15, 2.35, 5.75); eye.lookAt(2.6, 0, 11);
  const feedMat = new THREE.MeshBasicMaterial({ map: feed.texture, toneMapped: false }); mesh(new THREE.PlaneGeometry(1.08, 0.675), feedMat, -4.15, 1.34, -4.578);
  const rec = mesh(new THREE.CircleGeometry(0.014, 16), glow(0xff4a3d), -4.64, 1.63, -4.575);
  // cables from the cabinet to everything else, drawn in at the end
  const HUB: V3 = [-5.9, 2.1, -4.45], ends: V3[] = [[1.15, 2.6, 5.45], [0.3, 1.1, 5.05], [2.4, 2.65, 1.9], [0, 2.1, -2.6], [4.6, 2.05, -0.38], [-5.55, 1.78, 3.5], [-4.28, 1.2, 3.45], [-4.15, 1.72, -4.6]];
  const cableMat = Object.assign(glow(SIGNAL, 0), { depthTest: false }), cables = ends.map((e) => {
    const path = new THREE.CatmullRomCurve3([new THREE.Vector3(...HUB), new THREE.Vector3(HUB[0], 3, HUB[2]), new THREE.Vector3((HUB[0] + e[0]) / 2, 3.1, (HUB[2] + e[2]) / 2), new THREE.Vector3(e[0], 2.95, e[2]), new THREE.Vector3(...e)], false, "centripetal");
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

  let sharp = false, target = 0, now = 0, lift = -1, open = -1, frames = 0, last = 0, slow = 0, running = 0, lost = false;
  const v = new THREE.Vector3(), spots = LABELS.map((l) => ({ x: 0, y: 0, shown: 0, end: false, l }));
  function draw(time: number) {
    const t = now, s = time / 1000, evening = step(2.35, 2.95, t), inside = step(1.3, 1.7, t) * (1 - step(5.1, 5.5, t));
    camera.position.set(paths[0](t), paths[1](t), paths[2](t)); camera.rotation.set(paths[4](t), paths[3](t), 0, "YXZ");
    if (phone) { camera.translateZ(lens[3](t)); camera.fov = lens[0](t); camera.setViewOffset(width, height, lens[1](t) * height, lens[2](t) * height, width, height); }
    sky.lerpColors(day.sky, eve.sky, evening); (backdrop.material as THREE.MeshBasicMaterial).color.copy(sky); lawnMat.color.copy(sky); for (const m of tinted) m.color.copy(sky); for (const f of foliage) f.m.color.copy(f.day).lerp(sky, 0.75 * evening); for (const { m, power } of outside) m.envMapIntensity = power * (1 - 0.86 * evening); sun.color.lerpColors(day.sun, eve.sun, evening);
    sun.intensity = 3.3 - 2.65 * evening; fill.intensity = 0.42 - 0.12 * evening + 0.7 * inside * (1 - evening); scene.environmentIntensity = 0.24 - 0.12 * evening + (0.36 - 0.24 * evening) * inside;
    renderer.toneMappingExposure = 0.92 + 0.12 * evening;
    for (const { l, power } of lampLights) l.intensity = power * 0.62 * evening; bulbMat.emissiveIntensity = 3.2 * evening; wallLamp.emissiveIntensity = 0.3 + 3 * evening; for (const g of globes) g.emissiveIntensity = 2.4 * evening; stripMat.opacity = evening;
    const up = Math.max(1 - step(0.12, 0.6, t), step(5.05, 5.4, t)), swing = step(1.12, 1.5, t);
    if (up !== lift || swing !== open) { lift = up; open = swing; roof.position.y = up * 7; roofMat.opacity = ceilingMat.opacity = 1 - step(0.15, 0.85, up); roof.visible = up < 0.85; slab.castShadow = up < 0.4; door.rotation.y = swing * 1.75; renderer.shadowMap.needsUpdate = true; }
    (lockLight.material as THREE.MeshBasicMaterial).color.set(swing > 0.02 || t > 1.05 ? 0x5dff9b : 0xff5a4a);
    const seen = near(t, 1); cone.visible = seen > 0; (cone.material as THREE.MeshBasicMaterial).opacity = 0.22 * seen; cone.rotation.y = Math.sin(s * 0.7) * 0.9;
    const wifi = near(t, 2, 0.7); waves.forEach((w, i) => { const k = (s * 0.32 + i / 4) % 1; w.visible = wifi > 0; w.scale.set(0.2 + k * 2.6, 1.6, 0.2 + k * 2.6); w.position.y = AP.y - 0.05 - k * 0.75; (w.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.85 * wifi; });
    if (t > 3.2 && t < 4.7) {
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
    // Nothing moves in the shop while its text is on screen, so its product screens get one picture at full sharpness.
    const still = now === target && now === 5;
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
    /** One picture at a fixed moment, for scripts/capture-tour.mjs. */
    pose(t: number, pixels = ratio) { if (renderer.getPixelRatio() !== pixels || canvas.clientWidth !== width) resize(pixels); now = target = t; dirty = true; draw(1000 + t * 3000); return spots.map(({ x, y, shown, end, l }) => ({ chapter: l.chapter, text: l.text, below: l.below, x: x / width, y: y / height, shown, end })); },
    dispose() {
      cancelAnimationFrame(running); watcher.disconnect();
      scene.traverse((o) => { const x = o as THREE.Mesh; x.geometry?.dispose(); for (const m of [x.material].flat()) if (m) { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); } });
      feed.dispose(); env.dispose(); outdoors.dispose(); pmrem.dispose(); renderer.dispose();
    },
  };
}
export type House = ReturnType<typeof createHouse>;
