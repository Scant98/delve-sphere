// Floor-plan geometry (src/lib/floor.ts) and the texts of the page.
import { it } from "node:test";
import assert from "node:assert/strict";
import { arrange, clashes, findPlace, footOf, hits, hold, markToPlaced, nearest, nextName, pieceOf, placedToMark, roomOf, snap, type Placed } from "../src/lib/floor.ts";
import { hasText, translator } from "../src/lib/pos/text.ts";
import { readFileSync } from "node:fs";
import type { Table } from "../src/lib/types.ts";

const T = (name: string, seats: number, more: Partial<Table> = {}): Table => ({ id: name, name, seats, active: true, ...more });

it("shows a photograph only for exactly its own seats and shape", () => {
  assert.match(pieceOf(T("a", 2)).art!, /round-2/); assert.match(pieceOf(T("a", 4)).art!, /square-4/); assert.match(pieceOf(T("a", 6)).art!, /rectangle-6/);
  for (const t of [T("a", 1), T("a", 3), T("a", 5), T("a", 8), T("a", 200), T("a", 4, { shape: "round" }), T("a", 6, { shape: "square" })]) assert.equal(pieceOf(t).art, undefined);
});
it("turning swaps the space a table needs", () => {
  const f = footOf(T("a", 6)), g = footOf(T("a", 6, { rotation: 90 }));
  assert.deepEqual([g.w, g.h], [f.h, f.w]); assert.deepEqual(footOf(T("a", 6, { rotation: 180 })), f);
});
it("sets out unplaced tables without touching each other or the placed ones", () => {
  const all = Array.from({ length: 60 }, (_, i) => T(`T${i + 1}`, [2, 4, 6, 8, 12, 3][i % 6]));
  all[3] = { ...all[3], x: 500, y: 300 };
  const p = arrange(all), room = roomOf(p);
  assert.equal(p.length, 60); assert.deepEqual([p.find((x) => x.name === "T4")!.x, p.find((x) => x.name === "T4")!.y], [500, 300]);
  for (const a of p) { assert.ok(!clashes(a, p), a.name); const f = footOf(a); assert.ok(a.x - f.w / 2 >= 0 && a.y - f.h / 2 >= 0 && a.x + f.w / 2 <= room.w && a.y + f.h / 2 <= room.h); }
  assert.deepEqual(arrange(all), p);   // the same every time
});
it("keeps tables inside the walls, lines them up and never invents a position", () => {
  const a = { ...T("a", 4), x: 300, y: 200 } as Placed, b = { ...T("b", 4), x: 604, y: 206 } as Placed;
  assert.ok(hold({ ...a, x: -50, y: -50 }).x > footOf(a).w / 2);
  const s = snap(b, [a]); assert.equal(s.at.y, 200); assert.equal(s.guides.y, 200); assert.equal(s.guides.x, undefined); assert.equal(s.at.x % 5, 0);
  assert.ok(hits(a, { ...b, x: 400, y: 200 })); assert.ok(!hits(a, findPlace(T("c", 6), [a])));
});
it("landmarks take their own space, and tables without a place are set out around them", () => {
  const m = { id: "m", kind: "counter" as const, x: 300, y: 120, w: 560, h: 200 }, c = markToPlaced(m);
  assert.deepEqual(footOf(c), { w: 560, h: 200 }); assert.deepEqual(placedToMark(c), { ...m, zone: undefined });
  const p = arrange([T("T1", 4), T("T2", 6)], [c]); assert.equal(p.length, 2);   // the landmark is not a table
  for (const t of p) assert.ok(!hits(t, c), t.name);
  assert.ok(clashes({ ...T("a", 4), x: 300, y: 150 } as Placed, [c]));
});
it("something turned into its neighbour slides to the closest free spot", () => {
  const a = { ...T("a", 4), x: 300, y: 200 } as Placed, b = { ...T("b", 6, { rotation: 90 }), x: 420, y: 200 } as Placed, p = nearest(b, [a]);
  assert.ok(!clashes(p, [a])); assert.ok(Math.hypot(p.x - b.x, p.y - b.y) < 120); assert.equal(nearest(p, [a]), p);
});
it("names the next table after its neighbours", () => {
  const all = [T("T1", 2), T("T10", 2), T("T9", 2), T("V1", 4), T("T11", 2, { zone: "x" })];
  assert.equal(nextName(all.slice(0, 3), all), "T12"); assert.equal(nextName([all[3]], all), "V2"); assert.equal(nextName([], []), "T1"); assert.equal(nextName([T("Bar", 2)], [T("Bar", 2)]), "T1");
});
it("every text the page uses exists in English and Swahili", () => {
  const en = translator("en"), sw = translator("sw"), files = ["tables.tsx", "floor/canvas.tsx", "floor/panel.tsx", "floor/list.tsx"].map((f) => readFileSync(new URL(`../src/components/${f}`, import.meta.url), "utf8")).join();
  const keys = [...new Set([...files.matchAll(/"(fp_[a-z_]+)"/g)].map((m) => m[1]))]; assert.ok(keys.length > 40);
  for (const k of [...keys, "fp_free", "fp_occupied", "fp_billing", "fp_ready", "fp_round", "fp_square", "fp_rect", ...["counter", "bar", "kitchen", "entrance", "restroom"].map((k) => `fp_m_${k}`), ...["status", "time", "bill"].map((k) => `fp_show_${k}`)]) {
    assert.ok(hasText(k) || hasText(`${k}.other`), k);
    assert.notEqual(sw(k, 2), k, k); assert.notEqual(sw(k, 2), en(k, 2), `${k} is not translated`);
  }
});
