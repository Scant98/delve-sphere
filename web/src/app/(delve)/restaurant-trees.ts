// The trees around the 3D restaurant: broad leafy ones and coconut palms, built in code.
// Each crown is made of cards with a painted spray of leaves. The cards are lit as one round crown, not one by one, which is what makes them look full.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type P3 = [number, number, number];
/** Where a tree stands and how tall it is, in metres. */
export interface Spot { x: number; z: number; height: number; seed: number }

const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const UP = new THREE.Vector3(0, 1, 0);

/** Triangles with their own light direction and shade. */
class Cards {
  at: number[] = []; facing: number[] = []; uv: number[] = []; shade: number[] = [];
  corner(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: P3) { this.at.push(p.x, p.y, p.z); this.facing.push(n.x, n.y, n.z); this.uv.push(u, v); this.shade.push(...c); }
  done() {
    const g = new THREE.BufferGeometry();
    for (const [name, list, n] of [["position", this.at, 3], ["normal", this.facing, 3], ["uv", this.uv, 2], ["color", this.shade, 3]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    return g;
  }
}

/** A trunk or branch that follows a curve and gets thinner. */
function limb(points: THREE.Vector3[], from: number, to: number, sides: number, steps: number, flare = 0) {
  const path = new THREE.CatmullRomCurve3(points), g = new THREE.TubeGeometry(path, steps, 1, sides), p = g.attributes.position, uv = g.attributes.uv, long = path.getLength(), v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const k = i / steps, r = from + (to - from) * k + flare * Math.exp(-k * long * 3.5); path.getPointAt(k, c);
    for (let j = 0; j <= sides; j++) { const n = i * (sides + 1) + j; v.fromBufferAttribute(p, n).sub(c).setLength(r).add(c); p.setXYZ(n, v.x, v.y, v.z); uv.setXY(n, (j / sides) * 2, (k * long) / 0.9); }
  }
  return g;
}

function leafyTree({ x, z, height, seed }: Spot, ground: number, wood: THREE.BufferGeometry[], leaves: Cards) {
  const r = random(seed), V = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c), base = V(x, ground - 0.05, z), fork = V(x + (r() - 0.5) * 0.5, ground + height * 0.33, z + (r() - 0.5) * 0.5);
  const wide = height * 0.36, middle = V(x, ground + height * 0.66, z), thick = height * 0.032;
  wood.push(limb([base, V((base.x + fork.x) / 2 + 0.1, ground + height * 0.17, (base.z + fork.z) / 2 - 0.06), fork], thick, thick * 0.78, 12, 12, thick * 0.9));
  // clumps of leaves of many sizes, spread over an uneven dome with gaps between them
  const clumps: [THREE.Vector3, number][] = [], turn = r() * 6.3, MANY = 19;
  for (let i = 0; i < MANY; i++) { const f = (i + 0.5) / MANY, a = turn + i * 2.39996 + (r() - 0.5) * 0.6, d = wide * Math.sqrt(1 - f * f * 0.94) * (0.74 + r() * 0.34); clumps.push([V(x + Math.cos(a) * d, ground + height * (0.5 + f * 0.37 + (r() - 0.5) * 0.09), z + Math.sin(a) * d), height * (0.085 + r() * 0.065)]); }
  const n = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0), light = V(0, 0, 0), p = V(0, 0, 0), q = V(0, 0, 0);
  for (const [c, size] of clumps) {
    wood.push(limb([fork.clone().addScaledVector(UP, -0.12), fork.clone().lerp(c, 0.5).add(V((r() - 0.5) * 0.3, -height * 0.015, (r() - 0.5) * 0.3)), c], thick * 0.42, thick * 0.1, 7, 7));
    const count = Math.round(38 + (size / height) * 260);
    for (let i = 0; i < count; i++) {
      // evenly over a ball, a little inside its surface
      const h = 1 - (2 * (i + 0.5)) / count, a = i * 2.39996 + seed, w = Math.sqrt(1 - h * h), deep = 0.45 + 0.75 * r(); n.set(Math.cos(a) * w, h * 0.82, Math.sin(a) * w); p.copy(c).addScaledVector(n, size * deep);
      light.copy(p).sub(middle).divide(q.set(wide, height * 0.3, wide)); const out = Math.min(1, light.length()); light.normalize().multiplyScalar(0.75).add(n).addScaledVector(UP, 0.35).normalize();
      side.set(r() - 0.5, r() - 0.5, r() - 0.5).normalize(); up.set(r() - 0.5, r() - 0.5, r() - 0.5).cross(side).normalize();
      const half = height * (0.045 + r() * 0.03), dark = (0.3 + 0.7 * out * out) * (0.5 + 0.42 * deep) * (0.78 + 0.22 * h), hue = r(), col: P3 = [dark * (0.86 + hue * 0.3), dark * (0.94 + hue * 0.12), dark * (0.8 + hue * 0.12)];
      const at = (s: number, t: number) => leaves.corner(q.copy(p).addScaledVector(side, s * half).addScaledVector(up, t * half), light, (s + 1) / 2, (t + 1) / 2, col);
      at(-1, -1); at(1, -1); at(1, 1); at(-1, -1); at(1, 1); at(-1, 1);
    }
  }
}

function palm({ x, z, height, seed }: Spot, ground: number, wood: THREE.BufferGeometry[], fronds: Cards, nuts: THREE.BufferGeometry[]) {
  const r = random(seed), V = (a: number, b: number, c: number) => new THREE.Vector3(a, b, c), lean = r() * 6.3, bend = height * (0.1 + r() * 0.08), top = V(x + Math.cos(lean) * bend, ground + height, z + Math.sin(lean) * bend);
  wood.push(limb([V(x, ground - 0.05, z), V(x + Math.cos(lean) * bend * 0.12, ground + height * 0.35, z + Math.sin(lean) * bend * 0.12), V(x + Math.cos(lean) * bend * 0.5, ground + height * 0.72, z + Math.sin(lean) * bend * 0.5), top], 0.15, 0.095, 12, 22, 0.12));
  for (let i = 0; i < 7; i++) { const a = i * 0.9 + seed; nuts.push(new THREE.SphereGeometry(0.105, 10, 8).scale(1, 1.2, 1).translate(top.x + Math.cos(a) * 0.17, top.y - 0.16 - (i % 2) * 0.12, top.z + Math.sin(a) * 0.17)); }
  const COUNT = 26, STEPS = 9, out = V(0, 0, 0), across = V(0, 0, 0), light = V(0, 0, 0), q = V(0, 0, 0);
  for (let i = 0; i < COUNT; i++) {
    // young fronds stand up in the middle, old ones hang
    const age = i / COUNT, a = i * 2.39996 + seed, rise = 1.25 - age * 1.55, long = height * (0.4 + 0.07 * r()) * (0.78 + 0.35 * Math.sin(Math.min(1, age * 1.6) * 1.57)), wide = 0.42 + r() * 0.08, twist = (r() - 0.5) * 0.5;
    out.set(Math.cos(a), 0, Math.sin(a)); across.set(-Math.sin(a), 0, Math.cos(a)); const spine: THREE.Vector3[] = [], flat: number[] = []; let d = 0.05, y = 0;
    for (let k = 0; k <= STEPS; k++) { const tilt = rise - (k / STEPS) * (1.15 + age * 0.45); spine.push(V(top.x, top.y + y, top.z).addScaledVector(out, d)); flat.push(tilt); d += Math.cos(tilt) * (long / STEPS); y += Math.sin(tilt) * (long / STEPS); }
    const tone = (0.72 + r() * 0.3) * (1 - age * 0.22), col = (k: number): P3 => { const e = tone * (0.55 + 0.45 * Math.min(1, k / 3)); return [e * (0.95 + age * 0.35), e, e * 0.82]; };
    const at = (k: number, s: number) => { const t = flat[k], sag = -0.34 * Math.abs(s) * wide; light.copy(UP).multiplyScalar(Math.cos(t)).addScaledVector(out, -Math.sin(t) * 0.6).addScaledVector(across, s * 0.45).normalize(); q.copy(spine[k]).addScaledVector(across, s * wide).addScaledVector(UP, sag * Math.cos(t) + s * twist * 0.2 * (k / STEPS)); fronds.corner(q, light, (s + 1) / 2, k / STEPS, col(k)); };
    for (let k = 0; k < STEPS; k++) for (const [s0, s1] of [[-1, 0], [0, 1]]) { at(k, s0); at(k, s1); at(k + 1, s1); at(k, s0); at(k + 1, s1); at(k + 1, s0); }
  }
}

function canvas(w: number, h: number) { const c = document.createElement("canvas"); c.width = w; c.height = h; return { c, x: c.getContext("2d")! }; }
/** One spray of leaves on a clear background. */
function spray() {
  const { c, x } = canvas(512, 512), r = random(29);
  const leaf = (px: number, py: number, a: number, size: number, l: number) => {
    x.save(); x.translate(px, py); x.rotate(a); const g = x.createLinearGradient(0, -size * 0.3, 0, size * 0.3), h = 76 + r() * 22; g.addColorStop(0, `hsl(${h} 34% ${l + 5}%)`); g.addColorStop(0.5, `hsl(${h} 38% ${l}%)`); g.addColorStop(1, `hsl(${h + 6} 40% ${l - 4}%)`); x.fillStyle = g;
    x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(size * 0.4, -size * 0.38, size, 0); x.quadraticCurveTo(size * 0.4, size * 0.38, 0, 0); x.fill(); x.strokeStyle = `hsl(${h - 8} 32% ${l + 10}%)`; x.lineWidth = 1.4; x.beginPath(); x.moveTo(3, 0); x.lineTo(size * 0.9, 0); x.stroke(); x.restore();
  };
  // side twigs from one bent stem, so no two directions look the same
  const twig = (px: number, py: number, a: number, long: number, depth: number, l: number) => {
    const n = Math.max(3, Math.round(long / 19)); let cx = px, cy = py, turn = a;
    for (let k = 0; k < n; k++) {
      const nx = cx + Math.cos(turn) * (long / n), ny = cy + Math.sin(turn) * (long / n); x.strokeStyle = "#43381f"; x.lineWidth = 1 + depth * 1.3; x.beginPath(); x.moveTo(cx, cy); x.lineTo(nx, ny); x.stroke(); cx = nx; cy = ny; turn += (r() - 0.5) * 0.34;
      const s = k % 2 ? 1 : -1; if (depth) twig(cx, cy, turn + s * (0.7 + r() * 0.5), long * (0.5 - (k / n) * 0.22), depth - 1, l + r() * 6);
      leaf(cx, cy, turn + s * (0.7 + r() * 0.6), 24 + r() * 14, l + r() * 8); leaf(cx, cy, turn - s * (0.5 + r() * 0.8), 22 + r() * 13, l + r() * 8);
    }
    leaf(cx, cy, turn, 34, l + 6);
  };
  for (const [a, long, l] of [[2.5, 170, 13], [-0.6, 180, 14], [1.2, 185, 16], [-2.2, 175, 17], [0.3, 190, 20], [-1.4, 190, 21], [3.4, 165, 22]]) twig(256, 256, a, long, 2, l);
  return c;
}
/** One palm frond, stalk along the middle. */
function frond() {
  const { c, x } = canvas(256, 1024), r = random(17);
  for (let k = 0; k < 74; k++) { const y = 1016 - k * 13.4, f = k / 74, long = 126 * Math.min(1, 0.35 + f * 3.2) * Math.min(1, (1 - f) * 2.4 + 0.16); for (const s of [-1, 1]) {
    const l = 25 + r() * 13, tipY = y - 34 - f * 40 + (r() - 0.5) * 12, tip = 128 + s * long * (0.92 + r() * 0.08); x.fillStyle = `hsl(${82 + r() * 18} 46% ${l}%)`; x.beginPath(); x.moveTo(128, y + 5); x.quadraticCurveTo(128 + s * long * 0.5, y - 4, tip, tipY); x.quadraticCurveTo(128 + s * long * 0.45, y - 17, 128, y - 7); x.fill(); } }
  const g = x.createLinearGradient(0, 1024, 0, 0); g.addColorStop(0, "#a59a55"); g.addColorStop(1, "#7f9a48"); x.fillStyle = g; x.beginPath(); x.moveTo(121, 1024); x.lineTo(135, 1024); x.lineTo(129.5, 20); x.lineTo(126.5, 20); x.fill();
  return c;
}
/** Bark: cracks along a trunk, or the rings of a palm. */
function bark(rings: boolean) {
  const { c, x } = canvas(256, 256), r = random(rings ? 5 : 41); x.fillStyle = rings ? "#8d8069" : "#6d5a45"; x.fillRect(0, 0, 256, 256);
  if (rings) for (let i = 0; i < 9; i++) { const y = i * 28.44; x.fillStyle = "#5f543f"; x.fillRect(0, y, 256, 5); x.fillStyle = "#a3967c"; x.fillRect(0, y + 5, 256, 5); }
  for (let i = 0; i < 420; i++) { const w = rings ? 1 + r() * 2 : 1.5 + r() * 4, h = rings ? 4 + r() * 12 : 16 + r() * 58; x.fillStyle = r() < 0.6 ? `rgba(48,36,24,${0.12 + r() * 0.3})` : `rgba(176,156,126,${0.08 + r() * 0.2})`; x.fillRect(r() * 256, r() * 256 - h / 2, w, h); }
  return c;
}

/** All trees as a few meshes. `open` prepares a material for daylight; leaves are also returned, so the scene can darken them at night. */
export function plantTrees(broad: Spot[], palms: Spot[], ground: number, sharpness: number, open: (m: THREE.MeshStandardMaterial) => THREE.MeshStandardMaterial) {
  const group = new THREE.Group(), picture = (c: HTMLCanvasElement, repeat = false) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = sharpness; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const green = (c: HTMLCanvasElement) => {
    const m = open(new THREE.MeshStandardMaterial({ map: picture(c), vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.4, alphaToCoverage: true, roughness: 0.78 }));
    m.onBeforeCompile = (sh) => {   // the light direction is that of the crown on both sides of a card, and leaves keep their fullness far away
      sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", THREE.ShaderChunk.normal_fragment_begin.replace("gl_FrontFacing ? 1.0 : - 1.0", "1.0"))
        .replace("#include <alphatest_fragment>", "vec2 texel = vMapUv * vec2(textureSize(map, 0)); float far = max(0., .5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel))))); diffuseColor.a = min(1., diffuseColor.a * (1. + far * .4));\n#include <alphatest_fragment>");
    };
    return m;
  };
  const put = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; group.add(o); }, join = (list: THREE.BufferGeometry[]) => { const g = mergeGeometries(list); list.forEach((one) => one.dispose()); return g; };
  const wood: THREE.BufferGeometry[] = [], stems: THREE.BufferGeometry[] = [], nuts: THREE.BufferGeometry[] = [], crown = new Cards(), fronds = new Cards();
  for (const s of broad) leafyTree(s, ground, wood, crown);
  for (const s of palms) palm(s, ground, stems, fronds, nuts);
  const leaf = green(spray()), blade = green(frond()); leaf.color.setRGB(1.5, 1.62, 1.15);
  put(join(wood), open(new THREE.MeshStandardMaterial({ map: picture(bark(false), true), roughness: 0.95 }))); put(join(stems), open(new THREE.MeshStandardMaterial({ map: picture(bark(true), true), roughness: 0.95 })));
  put(join(nuts), open(new THREE.MeshStandardMaterial({ color: 0x6f7a2c, roughness: 0.6 }))); put(crown.done(), leaf); put(fronds.done(), blade);
  return { group, leaves: [leaf, blade] };
}
