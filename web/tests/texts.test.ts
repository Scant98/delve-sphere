// The till's texts come partly from the Android app's files: one removed there must not leave its bare name on the web.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { translator } from "../src/lib/pos/text.ts";

const SRC = path.join(import.meta.dirname, "../src");
const files = [...readdirSync(path.join(SRC, "components/pos")).map((f) => `components/pos/${f}`), "components/sign-in.tsx", "components/receipt.tsx", "components/receipt-paper.tsx", "lib/pos/receipt.ts"];
/** What stands between the brackets of each t(...), also when the text is chosen by a condition. */
function* calls(code: string) {
  for (const m of code.matchAll(/\bt\(/g)) { let i = m.index + 2, deep = 1; const from = i; while (deep && i < code.length) { const c = code[i++]; if (c === "(") deep++; else if (c === ")") deep--; } yield code.slice(from, i - 1); }
}
const used = new Set(files.flatMap((f) => [...calls(readFileSync(path.join(SRC, f), "utf8"))].flatMap((c) => [...c.matchAll(/^"([a-z0-9_]+)"|(?<!=== )"([a-z0-9]+(?:_[a-z0-9]+)+)"/g)].map((m) => (m[1] ?? m[2])!))));

describe("texts of the till", () => {
  for (const lang of ["en", "sw"] as const) it(`has every text that is used: ${lang}`, () => {
    assert.ok(used.size > 100);
    const t = translator(lang); assert.deepEqual([...used].filter((k) => t(k, 1) === k), []);
  });
});
