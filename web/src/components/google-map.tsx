"use client";
// Google's own map, with DELVE's pins on it. It is loaded only where a page shows it, and only when the server has a key.
import { useEffect, useRef, useState } from "react";
import type { Place } from "@/lib/types";
import { Spinner, cx } from "./ui";
import { useT } from "./pos/kit";

interface GMap { fitBounds(b: unknown, pad?: number): void; setCenter(p: Place): void; setZoom(n: number): void; addListener(e: string, f: (e: { latLng?: { lat(): number; lng(): number } }) => void): void }
interface GMarker { setMap(m: GMap | null): void; setPosition(p: Place): void; setIcon(i: unknown): void; setOpacity(n: number): void; setTitle(s: string): void; addListener(e: string, f: () => void): void }
interface GMaps { Map: new (e: HTMLElement, o: object) => GMap; Marker: new (o: object) => GMarker; LatLngBounds: new () => { extend(p: Place): void }; Size: new (w: number, h: number) => unknown; Point: new (x: number, y: number) => unknown }
declare global { interface Window { google?: { maps: GMaps }; gm_authFailure?: () => void; delveMapReady?: () => void } }

type State = "wait" | "on" | "bad" | "lost";
let state: State = "wait", asked = false;
const subs = new Set<() => void>(), set = (s: State) => { state = s; subs.forEach((f) => f()); };
function load(key: string) {
  if (asked) return;
  asked = true; if (state === "lost") set("wait");
  window.gm_authFailure = () => set("bad");
  window.delveMapReady = () => { if (state !== "bad") set("on"); };
  const s = document.createElement("script");
  s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=quarterly&loading=async&region=TZ&callback=delveMapReady`;
  s.async = true; s.onerror = () => { s.remove(); asked = false; set("lost"); };   // tried again when the map is next opened
  document.head.append(s);
}

export interface Pin extends Place { id: string; label: string; title: string; kind: "stop" | "rider"; faint?: boolean }
const DAR: Place = { lat: -6.7924, lng: 39.2083 };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function icon(g: GMaps, p: Pin) {
  const svg = p.kind === "rider"
    ? `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><circle cx="24" cy="24" r="22" fill="#007a7d" opacity=".22"/><circle cx="24" cy="24" r="16" fill="#0b4043" stroke="#fff" stroke-width="3"/><text x="24" y="29.5" text-anchor="middle" font-family="Arial" font-weight="600" font-size="15" fill="#fff">${esc(p.label.slice(0, 2))}</text></svg>`
    : `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="52"><path d="M24 50C24 50 41 33 41 20A17 17 0 1 0 7 20C7 33 24 50 24 50Z" fill="#b1501a" stroke="#fff" stroke-width="3"/><text x="24" y="25" text-anchor="middle" font-family="Arial" font-weight="600" font-size="13" fill="#fff">${esc(p.label.slice(0, 4))}</text></svg>`;
  return { url: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, scaledSize: new g.Size(48, p.kind === "rider" ? 48 : 52), anchor: new g.Point(24, p.kind === "rider" ? 24 : 50) };
}

/** `onPick`: tapping the map chooses a place. `label` names the map for people who cannot see it. */
export function GoogleMap({ mapsKey, pins, label, className, onPick, onPin }: { mapsKey: string; pins: Pin[]; label: string; className?: string; onPick?: (p: Place) => void; onPin?: (id: string) => void }) {
  const t = useT(), [now, setNow] = useState<State>(state), box = useRef<HTMLDivElement>(null), map = useRef<GMap | null>(null), marks = useRef(new Map<string, { m: GMarker; at: Place; stop?: () => void }>()), framed = useRef(""), pick = useRef(onPick), open = useRef(onPin);
  useEffect(() => { pick.current = onPick; open.current = onPin; });
  useEffect(() => { const f = () => setNow(state); subs.add(f); load(mapsKey); f(); return () => { subs.delete(f); }; }, [mapsKey]);
  useEffect(() => {
    const g = window.google?.maps;
    if (now !== "on" || !g || !box.current) return;
    if (!map.current) {
      map.current = new g.Map(box.current, { center: DAR, zoom: 12, clickableIcons: false, streetViewControl: false, mapTypeControl: false, fullscreenControl: false, gestureHandling: onPick ? "greedy" : "cooperative" });
      map.current.addListener("click", (e) => { if (e.latLng) pick.current?.({ lat: e.latLng.lat(), lng: e.latLng.lng() }); });
    }
    const here = map.current, seen = new Set(pins.map((p) => p.id));
    for (const [id, x] of marks.current) if (!seen.has(id)) { x.stop?.(); x.m.setMap(null); marks.current.delete(id); }
    for (const p of pins) {
      const to = { lat: p.lat, lng: p.lng }, old = marks.current.get(p.id);
      if (!old) {
        const m = new g.Marker({ map: here, position: to, icon: icon(g, p), title: p.title, zIndex: p.kind === "rider" ? 2 : 1, opacity: p.faint ? 0.5 : 1 });
        m.addListener("click", () => open.current?.(p.id)); marks.current.set(p.id, { m, at: to });
        continue;
      }
      old.m.setIcon(icon(g, p)); old.m.setTitle(p.title); old.m.setOpacity(p.faint ? 0.5 : 1);
      if (old.at.lat === to.lat && old.at.lng === to.lng) continue;
      old.stop?.();
      const from = old.at, began = performance.now(); let frame = 0;
      old.at = to;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { old.m.setPosition(to); continue; }
      const go = (n: number) => { const k = Math.min(1, (n - began) / 1200); old.m.setPosition({ lat: from.lat + (to.lat - from.lat) * k, lng: from.lng + (to.lng - from.lng) * k }); if (k < 1) frame = requestAnimationFrame(go); };
      frame = requestAnimationFrame(go); old.stop = () => cancelAnimationFrame(frame);
    }
    // Framed again only when somebody joins or leaves, so the map never jumps away from where a person is looking.
    const who = [...seen].sort().join();
    if (who !== framed.current && pins.length) {
      framed.current = who;
      if (pins.length === 1) { here.setCenter({ lat: pins[0].lat, lng: pins[0].lng }); here.setZoom(15); }
      else { const b = new g.LatLngBounds(); pins.forEach((p) => b.extend({ lat: p.lat, lng: p.lng })); here.fitBounds(b, 56); }
    }
  }, [now, pins, onPick]);
  useEffect(() => { const all = marks.current; return () => { for (const x of all.values()) { x.stop?.(); x.m.setMap(null); } all.clear(); }; }, []);
  return (
    <div className={cx("relative overflow-hidden bg-raised", className)}>
      <div ref={box} role="application" aria-label={label} className={cx("absolute inset-0", now !== "on" && "invisible")} />
      {now !== "on" && <p className="absolute inset-0 grid place-content-center justify-items-center gap-3 p-6 text-center text-signal">{now === "wait" && <Spinner className="size-6" />}{t(now === "wait" ? "dl_map_wait" : now === "bad" ? "dl_map_bad" : "dl_map_lost")}</p>}
    </div>
  );
}
