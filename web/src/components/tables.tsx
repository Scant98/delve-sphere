"use client";
import "./white.css";
import "./floor/floor.css";
import { useEffect, useId, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { authFonts } from "@/app/fonts";
import { MARK_KINDS, type FloorMark, type MarkKind, type Table, type TableShape } from "@/lib/types";
import { api, errMsg, fmtTime, uuid } from "@/lib/client";
import { arrange, clashes, findPlace, hold, MARK_SIZE, markToPlaced, nearest, nextName, pieceOf, placedToMark, type Placed } from "@/lib/floor";
import { formatTzs } from "@/lib/money";
import { isManager } from "@/lib/pos/ops";
import { FloorCanvas, type Show } from "./floor/canvas";
import { TableList } from "./floor/list";
import { TablePanel } from "./floor/panel";
import { FREE, StateIcon, tablesNow, type TableStatus } from "./floor/state";
import { keep, kept, setLang, useLang, useT } from "./pos/kit";
import { useNow, useStore } from "./store";
import { Button, cx, Empty, Field, Input, Modal, Notice, PageHeader, Select } from "./ui";

const zoneOf = (t: Table) => t.zone ?? "";
const same = (a: Table, b: Table) => a.name === b.name && a.seats === b.seats && zoneOf(a) === zoneOf(b) && a.x === b.x && a.y === b.y && (a.rotation ?? 0) === (b.rotation ?? 0) && a.shape === b.shape && (a as Placed).box?.w === (b as Placed).box?.w && (a as Placed).box?.h === (b as Placed).box?.h;
/** What the editor holds until Save: whole tables that differ, new ones included, and the ids to remove. Nothing here is saved yet. */
interface Draft { rows: Record<string, Placed>; gone: string[] }

export function TablesView() {
  const s = useStore(), t = useT(), lang = useLang(), clock = useNow(15000), router = useRouter();
  const [zone, setZone] = useState<string | null>(null), [sel, setSel] = useState<string | null>(null), [only, setOnly] = useState<TableStatus | "ready" | null>(null), [list, setList] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const [show, setShow] = useState<Show>("status"), [past, setPast] = useState<Draft[]>([]);
  useEffect(() => { const id = setTimeout(() => { const v = kept<Show>("delve_floor_show", "status"); if (v === "time" || v === "bill") setShow(v); }, 0); return () => clearTimeout(id); }, []);
  const [leave, setLeave] = useState<string | null>(null);   // "" = close the editor, otherwise the page that was asked for
  const [just, setJust] = useState<{ seq: number; rows: Table[]; gone: string[]; marks?: FloorMark[] } | null>(null);
  const boss = !!s.me && isManager(s.me.role);

  // Straight after saving, show what the server answered until the live stream has brought it here too.
  const saved = useMemo(() => {
    const live = s.tables.filter((x) => x.active);
    if (!just || s.seq >= just.seq) return live;
    const m = new Map(live.map((x) => [x.id, x]));
    just.rows.forEach((x) => m.set(x.id, x)); just.gone.forEach((id) => m.delete(id));
    return [...m.values()];
  }, [s.tables, s.seq, just]);
  const byZone = (all: Table[]) => { const m = new Map<string, Table[]>(); for (const x of all) m.set(zoneOf(x), [...(m.get(zoneOf(x)) ?? []), x]); return m; };
  const signs = useMemo(() => ((just && s.seq < just.seq && just.marks) || s.business?.floor || []).map(markToPlaced), [s.business?.floor, s.seq, just]);
  // Tables and landmarks together: they move, turn and make room by the same rules. A landmark has no orders and no name of its own.
  const placed = useMemo(() => [...[...byZone(saved)].flatMap(([z, l]) => arrange(l, signs.filter((m) => zoneOf(m) === z))), ...signs], [saved, signs]);
  const things = useMemo(() => {
    if (!draft) return placed;
    const m = new Map(placed.map((x) => [x.id, x]));
    Object.values(draft.rows).forEach((x) => m.set(x.id, x)); draft.gone.forEach((id) => m.delete(id));
    return [...m.values()];
  }, [placed, draft]);
  const tables = useMemo(() => things.filter((x) => !x.mark), [things]);
  const now = useMemo(() => tablesNow(tables, s.orders), [tables, s.orders]);

  const zones = [...new Set(things.map(zoneOf))].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  const at = zone !== null && (zones.includes(zone) || !zones.length) ? zone : zones[0] ?? "", here = tables.filter((x) => zoneOf(x) === at), room = things.filter((x) => zoneOf(x) === at), chosen = things.find((x) => x.id === sel);
  const areaName = (z: string) => z || t(zones.length > 1 ? "zone_other" : "fp_plan");
  const auto = saved.some((x) => x.x == null || x.y == null);

  // ---------- editing ----------
  const before = new Map<string, Table>([...saved, ...signs].map((x) => [x.id, x]));
  const changes = draft ? Object.values(draft.rows).filter((x) => !before.has(x.id) || !same(x, before.get(x.id)!) && !(before.get(x.id)!.x == null && same(x, placed.find((y) => y.id === x.id)!))).length + draft.gone.filter((id) => before.has(id)).length : 0;
  const dirty = changes > 0;
  const locked = (id: string) => (now.get(id) ?? FREE).status !== "free";
  const wrong = (x: Placed): string | null => {
    if (!draft?.rows[x.id] || x.mark) return null;
    if (!x.name.trim()) return "fp_name_missing";
    if (!Number.isInteger(x.seats) || x.seats < 1 || x.seats > 200) return "fp_seats_bad";
    return tables.some((o) => o.id !== x.id && o.name.trim().toLowerCase() === x.name.trim().toLowerCase()) ? "fp_name_used" : null;
  };
  const onTop = (x: Placed) => clashes(x, things.filter((o) => zoneOf(o) === zoneOf(x)));
  const put = (x: Placed) => { setErr(null); setDraft((d) => d && { ...d, rows: { ...d.rows, [x.id]: x } }); };
  /** Remembers how it was, for Undo. Typing is not a step. */
  const step = () => { if (draft) setPast((p) => [...p.slice(-29), draft]); };
  const undo = () => { const last = past.at(-1); if (!last) return; setPast(past.slice(0, -1)); setDraft(last); setSel(null); setErr(null); };
  const turn = (id: string) => { const x = things.find((y) => y.id === id); if (!x || locked(id)) return; step(); put(nearest(hold(x.box ? { ...x, box: { w: x.box.h, h: x.box.w } } : { ...x, rotation: (((x.rotation ?? 0) + 90) % 360) as Placed["rotation"] }), things.filter((o) => o.id !== x.id && zoneOf(o) === zoneOf(x)))); };
  function add(seats: number) {
    step();
    const name = nextName(here, tables), fresh = findPlace({ id: uuid(), name, seats, zone: at || undefined, active: true }, room);
    put(fresh); setSel(fresh.id);
  }
  function addMark(kind: MarkKind) {
    step();
    const { w, h } = MARK_SIZE[kind], fresh = findPlace(markToPlaced({ id: uuid(), kind, zone: at || undefined, x: 0, y: 0, w, h }), room);
    put(fresh); setSel(fresh.id);
  }
  const drop = (x: Placed) => { step(); setDraft((d) => { if (!d) return d; const rows = { ...d.rows }; delete rows[x.id]; return { rows, gone: before.has(x.id) ? [...d.gone, x.id] : d.gone }; }); setSel(null); };
  function change(x: Placed, patch: Partial<Placed>) {
    let next = { ...x, ...patch };
    // Another area is another room: find it a free place there.
    if ("zone" in patch && zoneOf(next) !== zoneOf(x)) next = findPlace(next, things.filter((o) => o.id !== x.id && zoneOf(o) === zoneOf(next)));
    if (next.seats >= 1 || next.box) {
      next = hold(next);
      // A table that grew into its neighbour looks for a free place instead of blocking the save.
      const near = things.filter((o) => o.id !== x.id && zoneOf(o) === zoneOf(next));
      if (!clashes(x, near)) next = nearest(next, near);
    }
    put(next);
  }
  const close = () => { setDraft(null); setPast([]); setErr(null); setLeave(null); setSel(null); };
  const quit = () => (dirty ? setLeave("") : close());
  async function save() {
    if (!draft) return;
    if (tables.some((x) => wrong(x))) return setErr(t("fp_fix_first"));
    if (Object.values(draft.rows).some((x) => !draft.gone.includes(x.id) && onTop(x))) return setErr(t("fp_no_room"));
    // Everything that differs from the server, and the places the page chose by itself for tables nobody had placed.
    const rows = tables.filter((x) => { const b = before.get(x.id); return !b || !same(x, b); });
    const gone = draft.gone.filter((id) => saved.some((x) => x.id === id)), marks = things.filter((x) => x.mark);
    const drawn = marks.length !== signs.length || marks.some((x) => { const b = before.get(x.id); return !b || !same(x, b); }) ? marks.map(placedToMark) : undefined;
    setBusy(true); setErr(null);
    try {
      const r = await api<{ tables: Table[]; seq: number }>("/tables/layout", { method: "PUT", body: { tables: rows.map((x) => ({ id: x.id, name: x.name.trim(), seats: x.seats, zone: x.zone?.trim() || null, x: x.x, y: x.y, rotation: x.rotation ?? 0, shape: x.shape ?? null })), remove: gone, marks: drawn } });
      setJust({ seq: r.seq, rows: r.tables, gone, marks: drawn }); close(); setNote(t("fp_saved"));
    } catch (e) { setErr(`${t("fp_save_failed")} ${errMsg(e)}`); }
    setBusy(false);
  }
  useEffect(() => { if (!note) return; const id = setTimeout(() => setNote(null), 4000); return () => clearTimeout(id); }, [note]);
  // Unsaved changes: ask before following a link or closing the window.
  useEffect(() => {
    if (!dirty) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    const link = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a[href]");
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault(); e.stopPropagation(); setLeave(a.getAttribute("href"));
    };
    window.addEventListener("beforeunload", stay); document.addEventListener("click", link, true);
    return () => { window.removeEventListener("beforeunload", stay); document.removeEventListener("click", link, true); };
  }, [dirty]);

  if (s.business?.vertical === "retail") return <Empty>{t("fp_retail")}</Empty>;
  const canSell = boss, counter = canSell && !!s.business?.modules.includes("counter"), stale = s.conn === "reconnecting" && !!s.lostAt, scope = list && !draft ? tables : here;
  const states = scope.map((x) => now.get(x.id) ?? FREE), count = (f: TableStatus | "ready") => states.filter((x) => (f === "ready" ? x.ready > 0 : x.status === f)).length, value = states.reduce((n, x) => n + x.total, 0);
  const TAB = (on: boolean) => cx("inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors", on ? "bg-raised font-semibold text-mist shadow-[inset_0_0_0_1px_var(--color-line)]" : "text-signal hover:text-mist");

  return (
    <div lang={lang} className={cx(authFonts, "fp-page")}>
      <PageHeader
        title={t("fp_title")} sub={`${s.business?.name ?? ""} · ${t("fp_count", tables.length)}`}
        actions={<>
          <div role="group" aria-label={t("language")} className="flex">{(["en", "sw"] as const).map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)} className={cx("min-h-11 min-w-11 rounded-lg px-2 text-sm font-medium", l === lang ? "text-teal-hi underline underline-offset-4" : "text-signal hover:text-mist")}>{l === "en" ? "English" : "Kiswahili"}</button>)}</div>
          {!draft && <div role="group" aria-label={t("fp_view")} className="flex rounded-xl border border-line bg-surface p-0.5">{([[false, "fp_plan"], [true, "fp_list"]] as const).map(([l, k]) => <button key={k} type="button" aria-pressed={list === l} onClick={() => { setList(l); setSel(null); }} className={cx("min-h-10 rounded-[10px] px-3.5 text-sm font-medium", list === l ? "bg-raised font-semibold text-mist shadow-[inset_0_0_0_1px_var(--color-line)]" : "text-signal hover:text-mist")}>{t(k)}</button>)}</div>}
          {!draft && boss && <Button onClick={() => { setList(false); setDraft({ rows: {}, gone: [] }); setSel(null); setOnly(null); setNote(null); }}>{t("fp_edit")}</Button>}
          {!draft && counter && <a href="/pos?sale=1" className="fp-metal inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold"><span aria-hidden="true" className="text-lg leading-none">+</span>{t("fp_counter_order")}</a>}
        </>}
      />
      {stale && <p role="status" className="mb-3 rounded-xl border border-warn bg-warn/10 px-4 py-2.5 text-sm font-medium text-warn">{t("fp_stale", fmtTime(s.lostAt!))}</p>}
      {(
        <div className="white flex h-[max(30rem,calc(100dvh-8rem))] flex-col overflow-hidden rounded-2xl border border-line">
          {draft && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-2 sm:px-4">
              <p className="font-semibold">{t("fp_editing")}</p>
              <p role="status" className={cx("text-sm", dirty || auto ? "font-medium text-warn" : "text-signal")}>{dirty ? t("fp_unsaved", changes) : auto ? t("fp_auto_unsaved") : t("fp_saved_all")}</p>
              <div className="ml-auto flex flex-wrap gap-2"><Button onClick={undo} disabled={busy || !past.length}>{t("fp_undo")}</Button><Button onClick={quit} disabled={busy}>{t("action_cancel")}</Button><Button variant="primary" className="fp-metal" busy={busy} disabled={!dirty && !auto} onClick={save}>{t(busy ? "fp_saving" : "fp_save")}</Button></div>
            </div>
          )}
          {err && <div className="border-b border-line p-2"><Notice tone="crit">{err}</Notice></div>}
          <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line px-2 sm:px-3">
            {list && !draft ? <p className="px-2 py-3 text-sm font-semibold">{t("fp_all_areas")}</p> : zones.length > 1 ? <div role="tablist" aria-label={t("fp_areas")} className="flex overflow-x-auto py-1.5">{zones.map((z) => { const n = tables.filter((x) => zoneOf(x) === z), used = n.filter((x) => (now.get(x.id) ?? FREE).status !== "free").length; return <button key={z} type="button" role="tab" aria-selected={z === at} onClick={() => { setZone(z); setSel(null); }} className={TAB(z === at)}>{areaName(z)}<span className="fig font-normal text-signal">{used}/{n.length}</span></button>; })}</div>
              : <p className="px-2 py-3 text-sm font-semibold">{areaName(at)}</p>}
            {!draft && scope.length > 0 && (
              // The legend is the summary too. Pressing a state dims the other tables, or leaves them out of the list.
              <div role="group" aria-label={t("fp_status")} className="no-scrollbar -mx-1 flex max-w-full items-center overflow-x-auto whitespace-nowrap py-1 sm:flex-wrap">
                {(["free", "occupied", "billing", "ready"] as const).map((f) => (f !== "ready" || count("ready") > 0) && (
                  <button key={f} type="button" aria-pressed={only === f} title={t("fp_hidden", t(`fp_${f}`))} onClick={() => setOnly(only === f ? null : f)} className={cx("inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-sm", only === f ? "fp-metal font-semibold" : "hover:bg-raised")}>
                    <StateIcon is={f} className={only === f ? "size-4 text-white" : "size-4"} />{t(`fp_${f}`)}<span className="fig font-semibold">{count(f)}</span></button>
                ))}
                {only && <button type="button" onClick={() => setOnly(null)} className="min-h-11 rounded-xl px-2.5 text-sm font-semibold text-teal-hi underline underline-offset-4">{t("fp_all")}</button>}
                {value > 0 && <p className="px-2.5 text-sm text-signal">{t("fp_open_value")} <span className="fig font-semibold text-mist">{formatTzs(value)}</span></p>}
              </div>
            )}
          </div>
          {list && !draft ? <TableList tables={tables} now={now} clock={clock} only={only} staff={s.staff} business={s.business!} canSell={canSell} boss={boss} areaName={areaName} /> :
          <div className={cx("min-h-0 flex-1", draft && "flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_19rem]")}>
            <div className="relative h-full min-h-0 flex-1">
              {!draft && here.length === 0 && !room.length ? <div className="grid h-full place-items-center content-center gap-4 bg-raised p-6 text-center text-signal"><p>{t(tables.length ? "fp_none_zone" : !boss ? "fp_none" : "fp_none_edit")}</p>{boss && <Button variant="primary" className="fp-metal min-h-12" onClick={() => setDraft({ rows: {}, gone: [] })}>{t("fp_setup")}</Button>}</div> : (
                <FloorCanvas
                  key={at} tables={room} show={show} onShow={!draft && states.some((x) => x.status !== "free") ? (v) => { setShow(v); keep("delve_floor_show", v); } : undefined} stale={stale} now={now} clock={clock} label={t("fp_plan_label", areaName(at))} selected={sel} onSelect={setSel} only={only}
                  edit={draft ? { locked, bad: (id) => { const x = room.find((y) => y.id === id)!; return !!wrong(x) || (!!draft.rows[id] && onTop(x)); }, onMove: (x) => { step(); put(x); }, onTurn: turn, onRefuse: () => setNote(t("fp_overlap")) } : undefined}
                  panel={!draft && chosen && !chosen.mark && zoneOf(chosen) === at ? <TablePanel key={chosen.id} table={chosen} now={now.get(chosen.id) ?? FREE} clock={clock} staff={s.staff} business={s.business!} canSell={boss} onClose={() => setSel(null)} /> : undefined}
                />
              )}
              {note && <p role="status" className="fp-glass absolute inset-x-0 top-3 z-30 mx-auto w-fit rounded-xl px-4 py-2.5 text-sm font-medium">{note}</p>}
            </div>
            {draft && (
              <aside className="max-h-[50%] shrink-0 space-y-4 overflow-y-auto border-t border-line p-4 lg:max-h-none lg:border-t-0 lg:border-l">
                <section aria-labelledby="fp-add"><h2 id="fp-add" className="mb-2 text-sm font-semibold">{t("fp_add")}</h2>
                  <div className="grid grid-cols-3 gap-2">{([2, 4, 6] as const).map((n) => { const p = pieceOf({ seats: n }); return <button key={n} type="button" onClick={() => add(n)} className="grid min-h-24 justify-items-center gap-1 rounded-xl border border-line bg-raised p-2 text-xs font-medium hover:border-teal"><span className="grid h-13 place-items-center"><Image unoptimized src={p.art!} alt="" width={p.w} height={p.h} className="max-h-13 w-auto max-w-full" /></span>{t("seats", n)}</button>; })}</div>
                  <p className="mt-2 text-xs text-signal">{t("fp_add_hint")}</p></section>
                <section aria-labelledby="fp-marks"><h2 id="fp-marks" className="mb-2 text-sm font-semibold">{t("fp_marks")}</h2>
                  <div className="flex flex-wrap gap-1.5">{MARK_KINDS.map((k) => <Button key={k} className="px-3" onClick={() => addMark(k)}>+ {t(`fp_m_${k}`)}</Button>)}</div></section>
                {!chosen ? <p className="text-sm text-signal">{t("fp_pick")}</p>
                  : locked(chosen.id) ? <Notice><strong className="block">{t("fp_details", chosen.name)}</strong>{t("fp_locked_text", chosen.name)}</Notice>
                  : chosen.mark ? <MarkBox x={chosen} onSize={(box) => { step(); change(chosen, { box }); }} onTurn={() => turn(chosen.id)} onRemove={() => drop(chosen)} />
                  : <Inspector key={chosen.id} x={chosen} zones={zones.filter(Boolean)} error={wrong(chosen)} onChange={(p) => { change(chosen, p); if ("zone" in p) setZone(p.zone ?? ""); }} onTurn={() => turn(chosen.id)} onRemove={() => drop(chosen)} />}
              </aside>
            )}
          </div>}
          {!draft && !list && auto && boss && here.length > 0 && <p className="border-t border-line px-4 py-2 text-xs text-signal">{t("fp_auto")}</p>}
        </div>
      )}
      {leave !== null && (
        <Modal title={t("fp_leave_title")} onClose={() => setLeave(null)}>
          <p className="mb-5 text-sm text-signal">{t("fp_leave_text")}</p>
          <div className="flex flex-wrap gap-2"><Button variant="danger" onClick={() => { const to = leave; close(); if (to) { if (to.startsWith("/") && !to.startsWith("/pos")) setTimeout(() => router.push(to)); else setTimeout(() => { location.href = to; }); } }}>{t("fp_discard")}</Button><Button onClick={() => setLeave(null)}>{t("fp_keep")}</Button></div>
        </Modal>
      )}
    </div>
  );
}

const SIZE = "grid size-11 place-items-center rounded-xl border border-line bg-raised text-lg hover:border-teal disabled:opacity-40";
/** A landmark: how long and how deep it is, turned or taken away. */
function MarkBox({ x, onSize, onTurn, onRemove }: { x: Placed; onSize: (b: { w: number; h: number }) => void; onTurn: () => void; onRemove: () => void }) {
  const t = useT(), b = x.box!;
  const row = (k: "w" | "h", label: string) => <div className="flex items-center justify-between gap-2 text-sm"><span>{label}</span><span className="flex items-center gap-2"><button type="button" className={SIZE} disabled={b[k] <= 40} aria-label={`${label} −`} onClick={() => onSize({ ...b, [k]: Math.max(40, b[k] - 20) })}>−</button><span className="fig w-14 text-center font-semibold">{(b[k] / 100).toFixed(1)} m</span><button type="button" className={SIZE} disabled={b[k] >= 1200} aria-label={`${label} +`} onClick={() => onSize({ ...b, [k]: b[k] + 20 })}>+</button></span></div>;
  return (
    <section className="space-y-3 border-t border-line pt-4" aria-label={t(`fp_m_${x.mark!}`)}>
      <h2 className="font-semibold">{t(`fp_m_${x.mark!}`)}</h2>
      {row("w", t("fp_width"))}{row("h", t("fp_depth"))}
      <div className="grid grid-cols-2 gap-2"><Button onClick={onTurn}>{t("fp_rotate")} 90°</Button><Button className="text-crit" onClick={onRemove}>{t("fp_mark_remove")}</Button></div>
      <p className="text-xs text-signal">{t("fp_move_help")}</p>
    </section>
  );
}

function Inspector({ x, zones, error, onChange, onTurn, onRemove }: { x: Placed; zones: string[]; error: string | null; onChange: (p: Partial<Placed>) => void; onTurn: () => void; onRemove: () => void }) {
  const t = useT(), areas = useId(), [seats, setSeats] = useState(String(x.seats || "")), [area, setArea] = useState(x.zone ?? ""), [sure, setSure] = useState(false);
  const moveTo = () => { const z = area.trim(); if (z !== zoneOf(x)) onChange({ zone: z || undefined }); };
  return (
    <div className="space-y-4">
      <Field label={t("fp_name")} error={error && error !== "fp_seats_bad" ? t(error) : undefined}>{(id, d) => <Input id={id} aria-describedby={d} value={x.name} maxLength={30} onChange={(e) => onChange({ name: e.target.value })} />}</Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("fp_seats")} error={error === "fp_seats_bad" ? t(error) : undefined}>{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" value={seats} onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 3); setSeats(v); onChange({ seats: Number(v) }); }} />}</Field>
        <Field label={t("fp_shape")}>{(id) => <Select id={id} value={x.shape ?? ""} onChange={(e) => onChange({ shape: (e.target.value || undefined) as TableShape | undefined })}><option value="">{t("fp_shape_auto")}</option>{(["round", "square", "rect"] as const).map((k) => <option key={k} value={k}>{t(`fp_${k}`)}</option>)}</Select>}</Field>
      </div>
      <Field label={t("fp_area")} hint={t("fp_area_hint")}>{(id, d) => <><Input id={id} aria-describedby={d} list={areas} value={area} maxLength={40} onChange={(e) => setArea(e.target.value)} onBlur={moveTo} onKeyDown={(e) => { if (e.key === "Enter") moveTo(); }} /><datalist id={areas}>{zones.map((z) => <option key={z} value={z} />)}</datalist></>}</Field>
      {x.seats > 0 && !pieceOf(x).art && <p className="text-xs text-signal">{t("fp_no_art")}</p>}
      <div className="grid grid-cols-2 gap-2"><Button onClick={onTurn}>{t("fp_rotate")} 90°</Button><Button className="text-crit" onClick={() => setSure(true)}>{t("fp_remove")}</Button></div>
      <p className="text-xs text-signal">{t("fp_move_help")}</p>
      {sure && <Modal title={t("fp_remove")} onClose={() => setSure(false)}><p className="mb-5 text-sm text-signal">{t("fp_remove_text", x.name)}</p><div className="flex gap-2"><Button variant="danger" onClick={onRemove}>{t("fp_remove")}</Button><Button onClick={() => setSure(false)}>{t("action_cancel")}</Button></div></Modal>}
    </div>
  );
}
