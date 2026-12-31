"use client";
// One clear glass lens for every hover, press and change of place in the app (not the public website). It lies over the thing under the mouse or the finger:
// the middle is clear, the rim bends what is behind it. Bending needs backdrop-filter: url(), which only Chromium has, and a device quick enough for it;
// elsewhere it is the same lens and the same movement without the bending. It never takes a click, and it stands still for people who ask for less motion.
import { useEffect } from "react";

interface Box { x: number; y: number; w: number; h: number; r: number }
const HIT = "button:not(:disabled),a[href],summary,select:not(:disabled)", GROUP = "nav,[role=tablist],[role=group],ul,ol,tbody,dialog,form,section", CHOSEN = '[aria-current="page"],[aria-selected="true"],[aria-pressed="true"]';
const NS = "http://www.w3.org/2000/svg", REST = 0.2;

/** Red and green say how far to look sideways and up or down: nothing in the middle, more towards the rim. */
function bendMap(w: number, h: number, r: number): string {
  const q = w * h > 60_000 ? 0.5 : 1, W = Math.max(2, Math.round(w * q)), H = Math.max(2, Math.round(h * q)), c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d"); if (!g) return "";
  const im = g.createImageData(W, H), d = im.data, R = Math.min(r, w / 2, h / 2), rim = Math.min(17, Math.min(w, h) * 0.27);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const x = (i + 0.5) / q - w / 2, y = (j + 0.5) / q - h / 2, qx = Math.abs(x) - (w / 2 - R), qy = Math.abs(y) - (h / 2 - R), ox = Math.max(qx, 0), oy = Math.max(qy, 0), l = Math.hypot(ox, oy), inside = R - l - Math.min(Math.max(qx, qy), 0);
    const nx = l > 0 ? ox / l : qx > qy ? 1 : 0, ny = l > 0 ? oy / l : qx > qy ? 0 : 1, m = inside < rim ? (1 - Math.max(0, inside) / rim) ** 2 : 0, p = (j * W + i) * 4;
    d[p] = 128 - Math.sign(x) * nx * m * 127; d[p + 1] = 128 - Math.sign(y) * ny * m * 127; d[p + 2] = 128; d[p + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return c.toDataURL();
}
/** The three colours bend a little differently: that is the thin coloured edge. */
function filter() {
  const el = (n: string, a: Record<string, string>) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
  const svg = el("svg", { width: "0", height: "0", "aria-hidden": "true", style: "position:absolute" }), f = el("filter", { id: "glass-bend", x: "0", y: "0", width: "100%", height: "100%", "color-interpolation-filters": "sRGB" }), map = el("feImage", { result: "m", preserveAspectRatio: "none", x: "0", y: "0" });
  f.append(map); const bends: Element[] = [];
  for (const [n, m] of [["r", "1 0 0 0 0 0 0 0 0 0 0 0 0 0 0"], ["g", "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0"], ["b", "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0"]]) { const b = el("feDisplacementMap", { in: "SourceGraphic", in2: "m", xChannelSelector: "R", yChannelSelector: "G", result: `d${n}` }); bends.push(b); f.append(b, el("feColorMatrix", { in: `d${n}`, values: `${m} 0 0 0 1 0`, result: n })); }
  f.append(el("feBlend", { in: "r", in2: "g", mode: "screen", result: "rg" }), el("feBlend", { in: "rg", in2: "b", mode: "screen" })); svg.append(f);
  return { svg, map, bends };
}

function start(): () => void {
  const calm = matchMedia("(prefers-reduced-motion: reduce)"), ua = navigator.userAgent, lens = document.createElement("i"), maps = new Map<string, string>(), off = new AbortController(), on = { signal: off.signal, passive: true } as const;
  let bend = /Chrom(e|ium)\//.test(ua) && !/iPhone|iPad/.test(ua) ? filter() : null, now: Box = { x: 0, y: 0, w: 0, h: 0, r: 0 }, target: Element | null = null, shown = false, carrying = false, frame = 0, mx = -1, my = -1, mouse = false, power = REST, map = "", slow = 0, timer = 0, late = 0;
  lens.id = "glass-lens"; lens.setAttribute("aria-hidden", "true");
  if (bend) { document.body.append(bend.svg); lens.className = "bend"; }
  const mapFor = (b: Box) => { const k = [b.w, b.h, b.r].map(Math.round).join(); let u = maps.get(k); if (!u) { u = bendMap(b.w, b.h, b.r); if (maps.size > 60) maps.clear(); maps.set(k, u); } return u; };
  const paint = () => {
    lens.style.cssText = `width:${now.w}px;height:${now.h}px;border-radius:${now.r}px;transform:translate(${now.x}px,${now.y}px)`;
    if (!bend) return;
    bend.map.setAttribute("href", map); bend.map.setAttribute("width", String(now.w)); bend.map.setAttribute("height", String(now.h));
    bend.bends.forEach((b, n) => b.setAttribute("scale", String((34 - n * 3) * power)));
  };
  const box = (t: Element): Box => {
    const b = t.getBoundingClientRect(), cs = getComputedStyle(t), pad = Math.min(parseFloat(cs.paddingLeft), parseFloat(cs.paddingRight)) || 0, group = !!t.closest("nav,[role=tablist],[role=group]"), p = group ? 3 : Math.max(Math.min(4, b.height * 0.06), Math.min(9, 13 - pad)), r = cs.borderTopLeftRadius.endsWith("%") ? b.height / 2 : parseFloat(cs.borderTopLeftRadius) || 0, h = b.height + 2 * p;
    return { x: b.left - p, y: b.top - p, w: b.width + 2 * p, h, r: Math.min(h / 2, Math.max(group ? 16 : 12, r + p)) };
  };
  const hide = () => { if (!shown) return; shown = false; target = null; lens.classList.remove("on", "down"); };
  const host = (t: Element) => t.closest("dialog") ?? document.body;
  const go = (to: Box, from: Box | null, t: Element, done?: () => void) => {
    const h = host(t); if (lens.parentNode !== h) h.append(lens);
    lens.classList.toggle("light", /^light|only light/.test(getComputedStyle(t).colorScheme)); lens.classList.add("on"); shown = true; cancelAnimationFrame(frame);
    if (bend) map = mapFor(to);
    const end = () => { now = to; power = REST; paint(); done?.(); };
    if (calm.matches) return end();
    const a = from ?? { ...to, x: to.x + to.w * 0.04, y: to.y + to.h * 0.04, w: to.w * 0.92, h: to.h * 0.92 }, far = Math.hypot(to.x - a.x, to.y - a.y), time = from ? (carrying ? Math.min(680, 460 + far * 0.45) : Math.min(460, 280 + far * 0.4)) : 200, side = Math.abs(to.x - a.x) > Math.abs(to.y - a.y), t0 = performance.now(); let last = t0, frames = 0;
    const step = (q: number) => {
      const p = Math.min(1, Math.max(0, (q - t0) / time)), k = !from ? 1 - (1 - p) ** 3 : p === 1 ? 1 : p < 0.5 ? (2 * p) ** 2 * (1.9 * 2 * p - 0.9) / 4 + p * p : ((2 * p - 2) ** 2 * (1.9 * (2 * p - 2) + 0.9) + 2) / 2, way = from ? Math.sin(Math.PI * p) : 0, st = way * Math.min(0.16, far / 1400), m = (n: keyof Box) => a[n] + (to[n] - a[n]) * k, w = m("w"), hh = m("h"), sw = side ? 1 + st : 1 - st * 0.4, sh = side ? 1 - st * 0.35 : 1 + st;
      now = { w: w * sw, h: hh * sh, x: m("x") - (w * sw - w) / 2, y: m("y") - (hh * sh - hh) / 2, r: m("r") }; power = from ? REST + (1 - REST) * way : REST * p; paint();
      frames++; const gap = q - last; last = q;
      // Bending costs the most. A till that cannot keep up three glides in a row goes on without it.
      if (p < 1) frame = requestAnimationFrame(step); else { if (from && bend && far > 40) { slow = (q - t0) / frames > 34 || gap > 120 ? slow + 1 : 0; if (slow >= 3) { bend.svg.remove(); bend = null; lens.classList.remove("bend"); } } end(); }
    };
    frame = requestAnimationFrame(step);
  };
  const hit = (el: Element | null) => { const t = el?.closest?.(HIT) ?? null; return t && !t.closest(".fp-move,[data-no-glass]") ? t : null; };
  const moveTo = (t: Element) => {
    if (t === target && shown) return;
    const b = box(t); if (!b.w || b.w > innerWidth * 1.02 || b.h > innerHeight * 0.8) return hide();
    const near = shown && lens.isConnected && lens.parentNode === host(t) && (target?.closest(GROUP) === t.closest(GROUP) || Math.hypot(b.x - now.x, b.y - now.y) < 360);
    target = t; go(b, near ? { ...now } : null, t);
  };
  /** The page changed under a mouse that did not move. */
  const again = () => { if (carrying || !mouse) return; const t = hit(document.elementFromPoint(mx, my)); if (!t) return hide(); const b = box(t); if (shown && lens.isConnected && Math.abs(b.x - now.x) < 3 && Math.abs(b.y - now.y) < 3 && Math.abs(b.w - now.w) < 3) target = t; else { target = null; moveTo(t); } };
  const soon = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(again, ms); };

  document.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse") return; mouse = true; mx = e.clientX; my = e.clientY; if (carrying || e.buttons) return; const t = hit(e.target as Element); if (t) moveTo(t); else hide(); }, on);
  document.addEventListener("pointerdown", (e) => { const t = hit(e.target as Element); if (e.pointerType !== "mouse") { mouse = false; if (t && !t.closest("nav,[role=tablist]")) { target = null; moveTo(t); } } lens.classList.add("down"); }, on);
  for (const k of ["pointerup", "pointercancel"] as const) document.addEventListener(k, (e) => { lens.classList.remove("down"); if (e.pointerType !== "mouse") setTimeout(() => { if (!carrying) hide(); }, 160); }, on);
  document.documentElement.addEventListener("pointerleave", () => { mouse = false; hide(); }, on);
  document.addEventListener("scroll", () => { if (carrying) return; hide(); soon(140); }, { ...on, capture: true });
  window.addEventListener("resize", hide, on);
  document.addEventListener("keydown", (e) => { if (e.key === "Tab") hide(); }, on);   // the keyboard has its own clear ring

  // A choice moved to a neighbour: the lens carries it over and settles into the soft pill.
  const seen = new MutationObserver((l) => {
    let from: Element | null = null, to: Element | null = null, changed = false;
    for (const m of l) { if (m.type === "childList") { if (![...m.addedNodes, ...m.removedNodes].every((n) => n === lens)) changed = true; continue; } const t = m.target as Element, is = t.matches(CHOSEN); if (is && m.oldValue !== t.getAttribute(m.attributeName!)) to = t; else if (!is && (m.oldValue === "true" || m.oldValue === "page")) from = t; }
    if (from && to && from.isConnected && !calm.matches && from.closest("nav,[role=tablist],[role=group]") && from.closest("nav,[role=tablist],[role=group]") === to.closest("nav,[role=tablist],[role=group]")) {
      const a = box(from), b = box(to), chosen = to, close = (x: Box) => Math.hypot(now.x - x.x, now.y - x.y) < 60;
      if (a.w > 0 && b.w > 0 && !(shown && mouse && close(b))) { carrying = true; chosen.classList.add("glass-carried"); clearTimeout(late); go(b, shown && close(a) ? { ...now } : a, chosen, () => { late = window.setTimeout(() => { carrying = false; chosen.classList.remove("glass-carried"); target = null; if (mouse) again(); else hide(); }, 120); }); return; }
    }
    if (changed) soon(120);
  });
  seen.observe(document.body, { subtree: true, childList: true, attributes: true, attributeOldValue: true, attributeFilter: ["aria-current", "aria-selected", "aria-pressed"] });
  return () => { off.abort(); seen.disconnect(); cancelAnimationFrame(frame); clearTimeout(timer); clearTimeout(late); lens.remove(); bend?.svg.remove(); };
}

/** Put once on every page of the app. The marker switches the borderless look on, already in the first paint. */
export function Glass() {
  useEffect(start, []);
  return <span hidden data-glass="" />;
}
