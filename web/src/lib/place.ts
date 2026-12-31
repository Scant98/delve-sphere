// Finds coordinates in what customers send: a WhatsApp location, a Google Maps link, or two plain numbers.
import type { Place } from "./types.ts";

const N = String.raw`(-?\d{1,3}(?:\.\d+)?)`, SEP = String.raw`\s*(?:,|%2C)\s*(?:\+|%20)?`;
const WAYS = [
  new RegExp(String.raw`!3d${N}!4d${N}`),                                                      // the pin of a place page
  new RegExp(String.raw`[?&](?:q|query|ll|destination|daddr|center)=(?:loc:)?${N}${SEP}${N}`, "i"),
  new RegExp(String.raw`@${N}${SEP}${N}`), new RegExp(String.raw`geo:${N}${SEP}${N}`, "i"),
  new RegExp(String.raw`^\s*\(?${N}(?:\s*,\s*|\s+)${N}\)?\s*$`),
];
export function placeIn(text: string): Place | null {
  for (const w of WAYS) {
    const m = w.exec(text);
    if (!m) continue;
    const lat = Number(m[1]), lng = Number(m[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng)) return { lat, lng };
  }
  return null;
}
/** Short links hide the place until they are opened, and DELVE does not open links for people. */
export const isShortLink = (text: string) => /(?:maps\.app\.)?goo\.gl\//i.test(text);
const at = (p: Place) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
/** Google Maps on the phone, with the way there. Free, and needs no key. */
export const wayTo = (to: Place | null, words: string) => `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(to ? at(to) : words)}`;
export const onMap = (p: Place) => `https://www.google.com/maps/search/?api=1&query=${at(p)}`;
/** Straight-line distance in metres. */
export function metres(a: Place, b: Place) {
  const r = Math.PI / 180, x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return Math.round(2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(x))));
}
