// The Menu page: which dish gets which photograph, and its texts.
import { it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dishPhoto } from "../src/lib/dish-photos.ts";
import { hasText, translator } from "../src/lib/pos/text.ts";

it("gives a photograph only to the dish it shows", () => {
  assert.match(dishPhoto("Chips Kuku")!, /chips-kuku/); assert.equal(dishPhoto("  PILAU "), dishPhoto("Pilau ya nyama")); assert.match(dishPhoto("Samaki wa Kupaka")!, /kupaka/); assert.match(dishPhoto("Cappuccíno")!, /cappuccino/);
  assert.match(dishPhoto("Samaki Choma")!, /samaki-choma/); assert.match(dishPhoto("Mishkaki ya Ng'ombe")!, /mishkaki/);
  for (const n of ["Mishkaki ya Kuku", "Kilimanjaro Lager", "Serengeti", "Soda Water", "Juisi ya Nanasi", "Chai ya Rangi", "Wali Samaki", "Pilau ya Kuku", "Chips Mayai", "Wali Kuku", "Kuku", "Ugali Samaki", "Ugali", ""]) assert.equal(dishPhoto(n), undefined, n);
  for (const n of ["chips kuku", "pilau", "nyama choma", "samaki wa kupaka", "cappuccino", "samaki choma", "mishkaki", "wali maharage", "chai ya maziwa", "juisi ya embe", "maji", "soda"]) assert.ok(existsSync(new URL(`../public${dishPhoto(n)}`, import.meta.url)), n);
});
it("every text of the page exists in English and Swahili", () => {
  const en = translator("en"), sw = translator("sw"), keys = [...new Set([...readFileSync(new URL("../src/components/menu.tsx", import.meta.url), "utf8").matchAll(/"(mn_[a-z_]+)"/g)].map((m) => m[1]))];
  assert.ok(keys.length > 40);
  for (const k of keys) { assert.ok(hasText(k) || hasText(`${k}.other`), k); assert.notEqual(sw(k, 2, 3), en(k, 2, 3), `${k} is not translated`); }
});
