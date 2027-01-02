// The Menu page: which dish gets which photograph, and its texts.
import { it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dishPhoto, dishPhotoSmall, ownPhoto } from "../src/lib/dish-photos.ts";
import { hasText, translator } from "../src/lib/pos/text.ts";

it("gives a photograph only to the dish it shows", () => {
  assert.match(dishPhoto("Chips Kuku")!, /chips-kuku/); assert.equal(dishPhoto("  PILAU "), dishPhoto("Pilau ya nyama")); assert.match(dishPhoto("Samaki wa Kupaka")!, /kupaka/); assert.match(dishPhoto("Cappuccíno")!, /cappuccino/);
  assert.match(dishPhoto("Samaki Choma")!, /samaki-choma/); assert.match(dishPhoto("Mishkaki ya Ng'ombe")!, /mishkaki/);
  for (const n of ["Mishkaki ya Kuku", "Kilimanjaro Lager", "Serengeti", "Soda Water", "Juisi ya Parachichi", "Chai ya Rangi", "Wali Samaki", "Pilau ya Kuku", "Chips Masala", "Wali Kuku", "Kuku", "Ugali Samaki", "Ugali", ""]) assert.equal(dishPhoto(n), undefined, n);
  for (const n of ["chips kuku", "pilau", "nyama choma", "samaki wa kupaka", "cappuccino", "samaki choma", "mishkaki", "wali maharage", "chai ya maziwa", "juisi ya embe", "maji", "soda"]) assert.ok(existsSync(new URL(`../public${dishPhoto(n)}`, import.meta.url)), n);
});
it("every text of the page exists in English and Swahili", () => {
  const en = translator("en"), sw = translator("sw"), keys = [...new Set([...readFileSync(new URL("../src/components/menu.tsx", import.meta.url), "utf8").matchAll(/"(mn_[a-z_]+)"/g)].map((m) => m[1]))];
  assert.ok(keys.length > 40);
  for (const k of keys) { assert.ok(hasText(k) || hasText(`${k}.other`), k); assert.notEqual(sw(k, 2, 3), en(k, 2, 3), `${k} is not translated`); }
});
it("has a small copy of every photograph, and the till keeps them all for offline", () => {
  const dir = (p: string) => readdirSync(new URL(p, import.meta.url)).filter((f) => f.endsWith(".webp")).sort(), full = dir("../public/menu/"), sw = readFileSync(new URL("../public/pos-sw.js", import.meta.url), "utf8");
  assert.deepEqual(dir("../public/menu/small/"), full);
  assert.deepEqual((JSON.parse(/DISHES = (\[.*?\])/.exec(sw)![1]) as string[]).map((n) => `${n}.webp`).sort(), full);
  for (const f of JSON.parse(/FLOOR = (\[.*?\])/.exec(sw)![1]) as string[]) assert.ok(existsSync(new URL(`../public${f}`, import.meta.url)), f);
  assert.equal(dishPhotoSmall("Pilau"), "/menu/small/pilau-nyama.webp"); assert.equal(dishPhotoSmall("Serengeti"), undefined);
});
it("a business's own photograph has an address that changes with every new one", () => {
  assert.equal(ownPhoto({ id: "a" }), undefined); assert.equal(ownPhoto({ id: "a", picture: "1" }), "/api/v1/products/a/picture?v=1"); assert.equal(ownPhoto({ id: "a", picture: "2" }, true), "/api/v1/products/a/picture?v=2&size=small");
});
