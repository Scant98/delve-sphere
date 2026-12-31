"use client";
// The floor seen from above. Furniture lives in a "world" measured in centimetres; names, states and hit areas are a separate layer
// in screen pixels, so they stay readable and easy to tap at every zoom.
import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { clashes, footOf, hold, pieceOf, roomOf, snap, type Guides, type Placed } from "@/lib/floor";
import { formatTzs } from "@/lib/money";
import { cx } from "../ui";
import { useAge, useT } from "../pos/kit";
import { FREE, StateIcon, type TableNow, type TableStatus } from "./state";

/** What the second line on a table says. The name and the state icon are always there. */
export type Show = "status" | "time" | "bill";
const figure = (n: number) => formatTzs(n).replace(/^TZS\s*/, "");
const TAP = 46, PAD = 14, FOOT = 62, MAX = 2.6, EASY = 0.56;   // EASY: below this, tables are too small to tap in a hurry
interface View { k: number; x: number; y: number }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Size of an element, following it as it changes. */
function useSize() {
  const [size, set] = useState({ w: 0, h: 0 });
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const o = new ResizeObserver(() => set({ w: el.offsetWidth, h: el.offsetHeight }));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, size] as const;
}

export interface CanvasProps {
  tables: Placed[]; now: Map<string, TableNow>; clock: number; label: string;
  selected: string | null; onSelect: (id: string | null) => void;
  only?: TableStatus | "ready" | null; show?: Show; onShow?: (s: Show) => void;
  /** Not connected: what is drawn may be out of date. */
  stale?: boolean;
  /** Editing: which tables may move, and what happens when one does. */
  edit?: { locked: (id: string) => boolean; bad: (id: string) => boolean; onMove: (t: Placed) => void; onTurn: (id: string) => void; onRefuse: () => void };
  panel?: ReactNode;
}

export function FloorCanvas({ tables, now, clock, label, selected, onSelect, only, show = "status", onShow, stale, edit, panel }: CanvasProps) {
  const t = useT(), age = useAge(), [box, size] = useSize(), [panelBox, panelSize] = useSize();
  const el = useRef<HTMLDivElement | null>(null);
  const [own, setOwn] = useState<View | "all" | null>(null);   // null = a comfortable start, "all" = the whole room, otherwise where the person went
  const [drag, setDrag] = useState<{ at: Placed; guides: Guides; bad: boolean } | null>(null);
  const grab = useRef<{ id: string; px: number; py: number; from: Placed; moved: boolean; last?: { at: Placed; bad: boolean } } | null>(null);
  const pan = useRef<{ px: number; py: number; from: View; moved: boolean } | null>(null);
  const room = roomOf(tables, edit && { w: 1000, h: 560 });
  const fitK = size.w ? Math.min((size.w - PAD * 2) / room.w, (size.h - PAD - FOOT) / room.h, 1.5) : 0;   // FOOT: the floating controls never cover the room
  const fit: View = { k: fitK, x: (size.w - room.w * fitK) / 2, y: PAD + (size.h - PAD - FOOT - room.h * fitK) / 2 };
  // A small screen starts at the top left at a size that is easy to tap, and slides; everywhere else the whole room fits.
  const start: View = fitK && fitK < EASY * 0.8 ? { k: EASY, x: room.w * EASY < size.w ? (size.w - room.w * EASY) / 2 : PAD / 2, y: PAD / 2 } : fit;
  const base = own === "all" ? fit : own ?? start, ready = size.w > 0, loose = base.k > fitK * 1.001;

  // The details panel floats over the floor. When it would cover the chosen table, the floor slides just enough to keep it in sight.
  const chosen = tables.find((x) => x.id === selected), side = size.w >= 640;
  let slideX = 0, slideY = 0;
  if (panel && chosen && panelSize.w) {
    const f = footOf(chosen), right = base.x + (chosen.x + f.w / 2) * base.k, left = base.x + (chosen.x - f.w / 2) * base.k, top = base.y + (chosen.y - f.h / 2) * base.k, bottom = base.y + (chosen.y + f.h / 2) * base.k;
    if (side) slideX = -Math.min(Math.max(0, right - (size.w - panelSize.w - 28)), Math.max(0, left - 12));
    else slideY = -Math.min(Math.max(0, bottom - (size.h - panelSize.h - 24)), Math.max(0, top - 12));
  }
  const v: View = { k: base.k, x: base.x + slideX, y: base.y + slideY };

  const zoom = useCallback((by: number, cx0?: number, cy0?: number) => {
    const px = cx0 ?? size.w / 2, py = cy0 ?? size.h / 2, k = clamp(base.k * by, fitK, Math.max(MAX, fitK));
    if (k <= fitK * 1.001) return setOwn("all");
    const f = k / base.k; setOwn({ k, x: px - (px - base.x) * f, y: py - (py - base.y) * f });
  }, [size.w, size.h, base.k, base.x, base.y, fitK]);

  // Pinch on a trackpad, or Ctrl/⌘ with the wheel. A plain wheel still scrolls the page.
  useEffect(() => {
    const node = el.current; if (!node) return;
    const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = node.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.004), e.clientX - r.x, e.clientY - r.y); };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, [zoom]);

  const others = (id: string) => tables.filter((x) => x.id !== id);
  const startMove = (e: PointerEvent, tb: Placed) => {
    if (!edit || edit.locked(tb.id) || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grab.current = { id: tb.id, px: e.clientX, py: e.clientY, from: tb, moved: false };
  };
  const move = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    const dx = e.clientX - g.px, dy = e.clientY - g.py;
    if (!g.moved && Math.hypot(dx, dy) < 5) return;
    if (!g.moved) { g.moved = true; onSelect(g.id); }
    const s = snap(hold({ ...g.from, x: g.from.x + dx / v.k, y: g.from.y + dy / v.k }), others(g.id));
    g.last = { at: s.at, bad: clashes(s.at, tables) };
    setDrag({ guides: s.guides, ...g.last });
  };
  const drop = (cancel: boolean) => {
    const g = grab.current; grab.current = null;
    if (!g?.moved) return;
    if (g.last && !cancel) { if (g.last.bad) edit?.onRefuse(); else edit?.onMove(g.last.at); }
    setDrag(null);
    skip.current = true; setTimeout(() => { skip.current = false; }, 0);   // the click that follows a drag is not a choice
  };
  const skip = useRef(false);
  const keys = (e: KeyboardEvent, tb: Placed) => {
    if (!edit) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d && e.key.toLowerCase() !== "r") return;
    e.preventDefault(); onSelect(tb.id);
    if (edit.locked(tb.id)) return;
    if (!d) return edit.onTurn(tb.id);
    // step on until there is a free place, so a table can pass its neighbour
    for (let n = 1; n <= 80; n++) {
      const step = (e.shiftKey ? 25 : 5) * n, to = hold({ ...tb, x: tb.x + d[0] * step, y: tb.y + d[1] * step });
      if (to.x === tb.x && to.y === tb.y) return;
      if (!clashes(to, tables)) return edit.onMove(to);
    }
  };

  const shown = tables.map((x) => (drag?.at.id === x.id ? drag.at : x)), glide = !drag && ready;
  return (
    <div
      ref={(n) => { el.current = n; return box(n); }} role="group" aria-label={label}
      className={cx("fp-box relative h-full min-h-0 overflow-hidden", loose && "fp-free", stale && "fp-stale")}
      onPointerDown={(e) => { if (e.button || (e.target as HTMLElement).closest("button,[data-panel]")) return; if (loose) e.currentTarget.setPointerCapture(e.pointerId); pan.current = { px: e.clientX, py: e.clientY, from: base, moved: false }; }}
      onPointerMove={(e) => {
        const p = pan.current; if (!p) return;
        const dx = e.clientX - p.px, dy = e.clientY - p.py;
        if (Math.hypot(dx, dy) > 5) p.moved = true;
        if (loose && p.moved) setOwn({ ...p.from, x: clamp(p.from.x + dx, 80 - room.w * p.from.k, size.w - 80), y: clamp(p.from.y + dy, 80 - room.h * p.from.k, size.h - 80) });
      }}
      onPointerUp={() => { const p = pan.current; pan.current = null; if (p && !p.moved) onSelect(null); }} onPointerCancel={() => { pan.current = null; }}
    >
      {ready && <>
        <div className={cx("fp-world", glide && !(own && own !== "all") && "fp-glide")} style={{ width: room.w, height: room.h, transform: `translate(${v.x}px, ${v.y}px) scale(${v.k})` }} aria-hidden="true">
          <div className="fp-floor" />
          {shown.map((x) => {
            if (x.mark) return <div key={x.id} data-mark={x.mark} className={cx("fp-mark", `fp-${x.mark}`, drag?.at.id === x.id && "fp-up")} style={{ left: x.x, top: x.y, width: x.box!.w, height: x.box!.h }}><i /></div>;
            const p = pieceOf(x);
            return (
              <div key={x.id} data-set={x.id} className={cx("fp-set", drag?.at.id === x.id && "fp-up", only && !matches(now.get(x.id) ?? FREE, only) && "fp-dim")} style={{ left: x.x, top: x.y, width: p.w, height: p.h }}>
                <div style={{ width: "100%", height: "100%", rotate: `${x.rotation ?? 0}deg` }}>
                  {p.art ? <Image unoptimized src={p.art} alt="" width={p.w} height={p.h} draggable={false} /> : <div className="fp-plain" style={{ borderRadius: p.shape === "round" ? "50%" : 14 }} />}
                </div>
              </div>
            );
          })}
          {drag?.guides.x != null && <div className="fp-guide" style={{ left: drag.guides.x, top: 0, width: 1.5 / v.k, height: room.h }} />}
          {drag?.guides.y != null && <div className="fp-guide" style={{ top: drag.guides.y, left: 0, height: 1.5 / v.k, width: room.w }} />}
        </div>
        {shown.map((x) => {
          if (x.mark && !edit) return <span key={x.id} className={cx("fp-sign", glide && !(own && own !== "all") && "fp-glide")} style={{ left: v.x + x.x * v.k, top: v.y + x.y * v.k }}>{t(`fp_m_${x.mark}`)}</span>;
          const f = footOf(x), p = x.mark ? { top: x.box!, art: undefined } : pieceOf(x), is = now.get(x.id) ?? FREE, w = Math.max(TAP, f.w * v.k), h = Math.max(TAP, f.h * v.k), locked = !!edit?.locked(x.id), roomy = Math.min(p.top.w, p.top.h) * v.k >= 74, tight = f.w * v.k < 74 && (!!edit || v.k < 0.4 || shown.some((o) => o.id !== x.id && Math.abs(o.y - x.y) * v.k < 46 && Math.abs(o.x - x.x) * v.k < 100));   // no room beside its neighbour for a word
          const word = t(`fp_${is.status}`), time = is.since && clock ? age(clock - is.since) : "";
          return (
            <button
              key={x.id} type="button" data-table={x.mark ? undefined : x.name} data-landmark={x.mark} aria-pressed={x.id === selected}
              aria-label={x.mark ? t(`fp_m_${x.mark}`) : [t("fp_details", x.name), t("seats", x.seats), edit ? (locked ? t("fp_locked") : "") : word, !edit && is.ready ? t("badge_ready", is.ready) : "", !edit && time, !edit && is.total ? formatTzs(is.total) : ""].filter(Boolean).join(", ")}
              className={cx("fp-hit", glide && !(own && own !== "all") && "fp-glide", edit && !locked && "fp-move", (edit?.bad(x.id) || (drag?.at.id === x.id && drag.bad)) && "fp-bad", only && !matches(is, only) && "fp-dim")}
              style={{ left: v.x + x.x * v.k, top: v.y + x.y * v.k, width: w, height: h, zIndex: drag?.at.id === x.id ? 3 : x.id === selected ? 2 : 1 }}
              onClick={() => { if (!skip.current) onSelect(x.id === selected && !edit ? null : x.id); }}
              onPointerDown={(e) => startMove(e, x)} onPointerMove={move} onPointerUp={() => drop(false)} onPointerCancel={() => drop(true)} onKeyDown={(e) => keys(e, x)}
            >
              {x.mark ? <span className="fp-sign relative translate-0">{t(`fp_m_${x.mark}`)}</span> : <span className="fp-plate">
                <span className="flex items-center gap-1 text-[15px] font-semibold text-mist">{tight && (!edit || locked) && <StateIcon is={edit ? "lock" : is.status} className="size-3.5" />}<span className="hd">{x.name}</span>{!edit && is.ready > 0 && <span className="-my-0.5 grid size-5 place-items-center rounded-full bg-teal"><StateIcon is="ready" className="size-3.5 text-white" /></span>}</span>
                {!edit && show !== "status" ? (is.status !== "free" ? <span className={cx("fig flex items-center gap-1 text-xs font-semibold", is.status === "billing" ? "text-warn" : "text-teal-hi")}>{!tight && <StateIcon is={is.status} className="size-3.5" />}{show === "time" ? time || "…" : figure(is.total)}</span> : tight ? null : <span className="flex items-center gap-1 text-xs font-medium text-signal"><StateIcon is="free" className="size-3.5" />{word}</span>)
                  : tight ? null : edit ? <span className="flex items-center gap-1 text-xs text-signal">{locked ? <><StateIcon is="lock" className="size-3.5" />{t("fp_locked")}</> : t("seats", x.seats)}</span>
                  : <span className={cx("flex items-center gap-1 text-xs font-medium", is.status === "billing" ? "text-warn" : is.status === "occupied" ? "text-teal-hi" : "text-signal")}><StateIcon is={is.status} className="size-3.5" />{word}</span>}
                {!edit && show === "status" && time && roomy && <span className="fig text-xs text-signal">{time}</span>}
                {!edit && !tight && !p.art && is.status === "free" && <span className="text-xs text-signal">{t("seats", x.seats)}</span>}
              </span>}
            </button>
          );
        })}
      </>}
      <div data-panel className="absolute right-3 bottom-3 left-3 z-10 flex flex-wrap-reverse items-end gap-2" style={{ pointerEvents: "none" }}>
      <div className="fp-glass pointer-events-auto flex overflow-hidden rounded-xl">
        {([["fp_zoom_out", "M5 12h14", () => zoom(1 / 1.35), !loose], ["fp_zoom_in", "M5 12h14M12 5v14", () => zoom(1.35), base.k >= MAX], ["fp_fit", "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", () => setOwn("all"), !loose]] as const).map(([k, d, go, off]) => (
          <button key={k} type="button" aria-label={t(k)} title={t(k)} disabled={off} onClick={go} className="grid size-11 place-items-center text-mist hover:bg-black/5 disabled:opacity-35">
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
          </button>
        ))}
      </div>
      {onShow && (
        <div role="group" aria-label={t("fp_show")} className="fp-glass pointer-events-auto flex rounded-xl p-0.5">{(["status", "time", "bill"] as const).map((k) => <button key={k} type="button" aria-pressed={show === k} onClick={() => onShow(k)} className={cx("min-h-10 rounded-[10px] px-3 text-sm font-medium", show === k ? "fp-metal" : "text-mist hover:bg-black/5")}>{t(`fp_show_${k}`)}</button>)}</div>
      )}
      </div>
      {panel && <div ref={panelBox} data-panel className={cx("fp-glass absolute z-20 overflow-y-auto rounded-2xl p-4", side ? "top-3 right-3 max-h-[calc(100%-1.5rem)] w-72" : "inset-x-2 bottom-2 max-h-[62%]")}>{panel}</div>}
    </div>
  );
}
const matches = (n: TableNow, only: TableStatus | "ready") => (only === "ready" ? n.ready > 0 : n.status === only);
