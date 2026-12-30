// Copies the Android app's texts (English and Swahili) for the web POS, so both apps say the same thing. Run after changing strings*.xml.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const res = new URL("../../android/app/src/main/res/", import.meta.url);
const clean = (s) => s.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\n/g, "\n").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const read = (dir) => {
  const out = {};
  for (const f of readdirSync(new URL(dir, res)).filter((f) => f.startsWith("strings")).sort()) {
    const xml = readFileSync(new URL(dir + f, res), "utf8");
    for (const [, k, v] of xml.matchAll(/<string name="(\w+)">([\s\S]*?)<\/string>/g)) out[k] = clean(v);
    for (const [, k, body] of xml.matchAll(/<plurals name="(\w+)">([\s\S]*?)<\/plurals>/g))
      for (const [, q, v] of body.matchAll(/<item quantity="(\w+)">([\s\S]*?)<\/item>/g)) out[`${k}.${q}`] = clean(v);
  }
  return out;
};
const text = { en: read("values/"), sw: read("values-sw/") };
const missing = Object.keys(text.en).filter((k) => !(k in text.sw));
if (missing.length) console.warn("No Swahili for:", missing.join(", "));
writeFileSync(new URL("../src/lib/pos/app-text.json", import.meta.url), JSON.stringify(text, null, 1) + "\n");
console.log(Object.keys(text.en).length, "texts");
