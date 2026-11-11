import { test } from "node:test";
import assert from "node:assert/strict";
import { vatOf } from "./money.ts";

test("SPEC §3 VAT vectors (rate 18)", () => {
  const v: [number, number][] = [[11800, 1800], [1000, 153], [5500, 839], [2500, 381], [0, 0], [1, 0], [3, 0], [4, 1]];
  for (const [t, e] of v) assert.equal(vatOf(t, 18), e, `total ${t}`);
  assert.equal(vatOf(11800, 0), 0);
});
