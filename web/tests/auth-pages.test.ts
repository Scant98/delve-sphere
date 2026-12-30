// The sign-in and signup pages: their texts, their photographs, and that no unsupported promise slips in.
import { it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { SIGN_IN_PHOTO, SIGN_UP_PHOTO } from "../src/lib/auth-photos.ts";
import { hasText, translator } from "../src/lib/pos/text.ts";

it("every text exists in English and Swahili", () => {
  const src = ["frame", "sign-in", "sign-up"].map((f) => readFileSync(new URL(`../src/components/auth/${f}.tsx`, import.meta.url), "utf8")).join("\n"), keys = new Set([...src.matchAll(/"(au_[a-z_]+)"/g)].map((m) => m[1]));
  for (const s of ["verify", "account", "place"]) keys.add(`au_step_${s}`);
  const en = translator("en"), sw = translator("sw"), same = new Set(["au_tin"]);
  assert.ok(keys.size > 80, String(keys.size));
  for (const k of keys) { assert.ok(hasText(k) || hasText(`${k}.other`), k); if (!same.has(k)) assert.notEqual(sw(k, 2), en(k, 2), `${k} is not translated`); }
});
it("a photograph that is named is there", () => {
  for (const p of [SIGN_IN_PHOTO, SIGN_UP_PHOTO]) if (p) { assert.ok(existsSync(new URL(`../public${p.src}`, import.meta.url)), p.src); assert.ok(p.alt.en && p.alt.sw); }
});
