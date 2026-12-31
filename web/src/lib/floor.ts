// Floor-plan geometry, in centimetres. No React here, so the rules can be tested on their own.
import type { FloorMark, MarkKind, Table, TableShape } from "./types.ts";

export interface Size { w: number; h: number }
/** Something with a place on the floor: a table, or a landmark dressed as one (`mark`, with its own size), so both move, turn and make room by the same rules. */
export type Placed = Table & { x: number; y: number; mark?: MarkKind; box?: Size };
export const MARK_SIZE: Record<MarkKind, Size> = { counter: { w: 260, h: 70 }, bar: { w: 300, h: 70 }, kitchen: { w: 260, h: 150 }, entrance: { w: 130, h: 50 }, restroom: { w: 150, h: 130 } };
export const markToPlaced = (m: FloorMark): Placed => ({ id: m.id, name: m.kind, seats: 0, active: true, zone: m.zone || undefined, x: m.x, y: m.y, mark: m.kind, box: { w: m.w, h: m.h } });
export const placedToMark = (p: Placed): FloorMark => ({ id: p.id, kind: p.mark!, zone: p.zone || undefined, x: p.x, y: p.y, w: p.box!.w, h: p.box!.h });
export interface Piece extends Size { shape: TableShape; top: Size; art?: string }   // w/h include the chairs, before turning

/** The three photographed sets. One chair is 55 cm wide in all of them, so they stay in proportion to each other. */
const ART: Record<string, { art: string } & Size & { top: Size }> = {
  "round-2": { art: "/floor/delve-table-round-2.webp", w: 84, h: 155, top: { w: 84, h: 87 } },
  "square-4": { art: "/floor/delve-table-square-4.webp", w: 174, h: 175, top: { w: 94, h: 97 } },
  "rect-6": { art: "/floor/delve-table-rectangle-6.webp", w: 268, h: 158, top: { w: 207, h: 86 } },
};
export const shapeOf = (t: Pick<Table, "seats" | "shape">): TableShape => t.shape ?? (t.seats <= 2 ? "round" : t.seats <= 4 ? "square" : "rect");

/** A photograph when there is one for exactly this shape and number of seats; otherwise a plain table of a sensible size. */
export function pieceOf(t: Pick<Table, "seats" | "shape">): Piece {
  const shape = shapeOf(t), a = ART[`${shape}-${t.seats}`];
  if (a) return { shape, ...a };
  const cap = (n: number) => Math.min(480, Math.round(n));
  const top = shape === "round" ? { w: cap(Math.max(75, 20 * t.seats)), h: cap(Math.max(75, 20 * t.seats)) }
    : shape === "square" ? { w: cap(Math.max(75, 18 * t.seats)), h: cap(Math.max(75, 18 * t.seats)) }
    : { w: cap(Math.max(130, Math.ceil(t.seats / 2) * 62)), h: 88 };
  return { shape, top, w: top.w + 70, h: top.h + 70 };   // room to sit all round
}
/** Space on the floor once turned. */
export function footOf(t: Pick<Placed, "seats" | "shape" | "rotation" | "box">): Size {
  if (t.box) return t.box;
  const p = pieceOf(t);
  return (t.rotation ?? 0) % 180 ? { w: p.h, h: p.w } : { w: p.w, h: p.h };
}
const WALL = 20, LIMIT = 6000;
export function hits(a: Placed, b: Placed, gap = 0): boolean {
  const p = footOf(a), q = footOf(b);
  return Math.abs(a.x - b.x) < (p.w + q.w) / 2 + gap && Math.abs(a.y - b.y) < (p.h + q.h) / 2 + gap;
}
export const clashes = (t: Placed, all: Placed[]) => all.some((o) => o.id !== t.id && hits(t, o));
/** Keeps the whole table inside the walls. The room itself grows to the right and downwards. */
export function hold(t: Placed): Placed {
  const f = footOf(t), c = (v: number, half: number) => Math.round(Math.max(half + WALL, Math.min(LIMIT - half - WALL, v)));
  return { ...t, x: c(t.x, f.w / 2), y: c(t.y, f.h / 2) };
}
const isPlaced = (t: Table): t is Placed => t.x != null && t.y != null;
export const byName = (a: Table, b: Table) => a.name.localeCompare(b.name, undefined, { numeric: true }) || a.id.localeCompare(b.id);

/** First free place, row by row, with room to walk between tables. */
export function findPlace(t: Table, others: Placed[], width = 1000): Placed {
  const f = footOf(t);
  for (let y = f.h / 2 + 40; ; y += 20)
    for (let x = f.w / 2 + 40; x + f.w / 2 + 40 <= Math.max(width, f.w + 80); x += 20) {
      const p = { ...t, x: Math.round(x), y: Math.round(y) };
      if (y > LIMIT || !others.some((o) => hits(p, o, 45))) return p;
    }
}
/** The closest free spot to where it is now, for something that was turned or made larger. Falls back to the first free place. */
export function nearest(t: Placed, others: Placed[]): Placed {
  if (!clashes(t, others)) return t;
  for (let r = 10; r <= 700; r += 10) {
    let best: Placed | undefined, far = Infinity;
    for (let i = 0; i < 24; i++) {
      const p = hold({ ...t, x: t.x + r * Math.cos((i * Math.PI) / 12), y: t.y + r * Math.sin((i * Math.PI) / 12) }), d = Math.hypot(p.x - t.x, p.y - t.y);
      if (d < far && !clashes(p, others)) { best = p; far = d; }
    }
    if (best) return best;
  }
  return findPlace(t, others);
}
/** Every table of one zone with a position. Tables nobody has placed yet are set out in rows; saved ones never move. */
export function arrange(tables: Table[], around: Placed[] = []): Placed[] {
  const done = tables.filter(isPlaced);
  for (const t of tables.filter((x) => !isPlaced(x)).sort(byName)) done.push(findPlace(t, [...done, ...around]));
  return done.sort(byName);
}
/** The room is as large as its tables need, and never tiny. The editor asks for a larger one, so there is floor to move into. */
export function roomOf(tables: Placed[], min: Size = { w: 720, h: 400 }): Size {
  let { w, h } = min;
  for (const t of tables) { const f = footOf(t); w = Math.max(w, t.x + f.w / 2 + 40); h = Math.max(h, t.y + f.h / 2 + 40); }
  return { w: Math.round(w), h: Math.round(h) };
}
export interface Guides { x?: number; y?: number }
/** Lines the middle of a table up with its neighbours when it is within `near` cm; otherwise steps of 5 cm. */
export function snap(t: Placed, others: Placed[], near = 9): { at: Placed; guides: Guides } {
  const best = (v: number, list: number[]) => list.reduce<number | undefined>((b, o) => (Math.abs(o - v) <= near && (b === undefined || Math.abs(o - v) < Math.abs(b - v)) ? o : b), undefined);
  const gx = best(t.x, others.map((o) => o.x)), gy = best(t.y, others.map((o) => o.y));
  const at = hold({ ...t, x: gx ?? Math.round(t.x / 5) * 5, y: gy ?? Math.round(t.y / 5) * 5 });
  return { at, guides: { x: at.x === gx ? gx : undefined, y: at.y === gy ? gy : undefined } };
}
/** "T9" after T8; starts from the names already in use in that zone. */
export function nextName(zoneTables: Table[], all: Table[]): string {
  const used = new Set(all.map((t) => t.name.trim().toLowerCase()));
  const last = [...zoneTables].sort(byName).reverse().map((t) => /^(.*?)(\d+)$/.exec(t.name.trim())).find(Boolean);
  const head = last?.[1] ?? "T";
  for (let n = last ? Number(last[2]) + 1 : 1; ; n++) if (!used.has(`${head}${n}`.toLowerCase())) return `${head}${n}`;
}
