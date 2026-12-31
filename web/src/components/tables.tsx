"use client";
import "./white.css";
import "./floor/floor.css";
import { useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import type { Table, TableShape } from "@/lib/types";
import { api, errMsg, uuid } from "@/lib/client";
import { arrange, clashes, findPlace, hold, nextName, pieceOf, type Placed } from "@/lib/floor";
import { formatTzs } from "@/lib/money";
import { isManager } from "@/lib/pos/ops";
import { FloorCanvas } from "./floor/canvas";
import { TablePanel } from "./floor/panel";
import { FREE, StateIcon, tablesNow, type TableStatus } from "./floor/state";
import { setLang, useLang, useT } from "./pos/kit";
import { useNow, useStore } from "./store";
import { Button, Confirm, cx, Empty, Field, Input, Modal, Notice, PageHeader, Select } from "./ui";

const zoneOf = (t: Table) => t.zone ?? "";
const same = (a: Table, b: Table) => a.name === b.name && a.seats === b.seats && zoneOf(a) === zoneOf(b) && a.x === b.x && a.y === b.y && (a.rotation ?? 0) === (b.rotation ?? 0) && a.shape === b.shape;
/** What the editor holds until Save: whole tables that differ, new ones included, and the ids to remove. Nothing here is saved yet. */
interface Draft { rows: Record<string, Placed>; gone: string[] }

export function TablesView() {
  const s = useStore(), t = useT(), lang = useLang(), clock = useNow(15000), router = useRouter();
  const [zone, setZone] = useState<string | null>(null), [sel, setSel] = useState<string | null>(null), [only, setOnly] = useState<TableStatus | "ready" | null>(null), [list, setList] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const [leave, setLeave] = useState<string | null>(null);   // "" = close the editor, otherwise the page that was asked for
  const [just, setJust] = useState<{ seq: number; rows: Table[]; gone: string[] } | null>(null);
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
  const placed = useMemo(() => [...byZone(saved).values()].flatMap(arrange), [saved]);
  const tables = useMemo(() => {
    if (!draft) return placed;
    const m = new Map(placed.map((x) => [x.id, x]));
    Object.values(draft.rows).forEach((x) => m.set(x.id, x)); draft.gone.forEach((id) => m.delete(id));
    return [...m.values()];
  }, [placed, draft]);
  const now = useMemo(() => tablesNow(tables, s.orders), [tables, s.orders]);

  const zones = [...new Set(tables.map(zoneOf))].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  const at = zone !== null && (zones.includes(zone) || !zones.length) ? zone : zones[0] ?? "", here = tables.filter((x) => zoneOf(x) === at), chosen = tables.find((x) => x.id === sel);
  const areaName = (z: string) => z || t(zones.length > 1 ? "zone_other" : "fp_plan");
  const auto = saved.some((x) => x.x == null || x.y == null);

  // ---------- editing ----------
  const before = new Map(saved.map((x) => [x.id, x]));
  const changes = draft ? Object.values(draft.rows).filter((x) => !before.has(x.id) || !same(x, before.get(x.id)!) && !(before.get(x.id)!.x == null && same(x, placed.find((y) => y.id === x.id)!))).length + draft.gone.filter((id) => before.has(id)).length : 0;
  const dirty = changes > 0;
  const locked = (id: string) => (now.get(id) ?? FREE).status !== "free";
  const wrong = (x: Placed): string | null => {
    if (!draft?.rows[x.id]) return null;
    if (!x.name.trim()) return "fp_name_missing";
    if (!Number.isInteger(x.seats) || x.seats < 1 || x.seats > 200) return "fp_seats_bad";
    return tables.some((o) => o.id !== x.id && o.name.trim().toLowerCase() === x.name.trim().toLowerCase()) ? "fp_name_used" : null;
  };
  const onTop = (x: Placed) => clashes(x, tables.filter((o) => zoneOf(o) === zoneOf(x)));
  const put = (x: Placed) => { setErr(null); setDraft((d) => d && { ...d, rows: { ...d.rows, [x.id]: x } }); };
  const turn = (id: string) => { const x = tables.find((y) => y.id === id); if (x && !locked(id)) put(hold({ ...x, rotation: (((x.rotation ?? 0) + 90) % 360) as Placed["rotation"] })); };
  function add() {
    const name = nextName(here, tables), fresh = findPlace({ id: uuid(), name, seats: 4, zone: at || undefined, active: true }, here);
    put(fresh); setSel(fresh.id);
  }
  function change(x: Placed, patch: Partial<Placed>) {
    let next = { ...x, ...patch };
    // Another area is another room: find it a free place there.
    if ("zone" in patch && zoneOf(next) !== zoneOf(x)) next = findPlace(next, tables.filter((o) => o.id !== x.id && zoneOf(o) === zoneOf(next)));
    if (next.seats >= 1) {
      next = hold(next);
      // A table that grew into its neighbour looks for a free place instead of blocking the save.
      const near = tables.filter((o) => o.id !== x.id && zoneOf(o) === zoneOf(next));
      if (clashes(next, near) && !clashes(x, near)) next = findPlace(next, near);
    }
    put(next);
  }
  const close = () => { setDraft(null); setErr(null); setLeave(null); setSel(null); };
  const quit = () => (dirty ? setLeave("") : close());
  async function save() {
    if (!draft) return;
    if (tables.some((x) => wrong(x))) return setErr(t("fp_fix_first"));
    if (Object.values(draft.rows).some((x) => !draft.gone.includes(x.id) && onTop(x))) return setErr(t("fp_no_room"));
    // Everything that differs from the server, and the places the page chose by itself for tables nobody had placed.
    const rows = tables.filter((x) => { const b = before.get(x.id); return !b || !same(x, b); });
    const gone = draft.gone.filter((id) => before.has(id));
    setBusy(true); setErr(null);
    try {
      const r = await api<{ tables: Table[]; seq: number }>("/tables/layout", { method: "PUT", body: { tables: rows.map((x) => ({ id: x.id, name: x.name.trim(), seats: x.seats, zone: x.zone?.trim() || null, x: x.x, y: x.y, rotation: x.rotation ?? 0, shape: x.shape ?? null })), remove: gone } });
      setJust({ seq: r.seq, rows: r.tables, gone }); close(); setNote(t("fp_saved"));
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
  const states = here.map((x) => now.get(x.id) ?? FREE), count = (f: TableStatus | "ready") => states.filter((x) => (f === "ready" ? x.ready > 0 : x.status === f)).length, value = states.reduce((n, x) => n + x.total, 0);
  const TAB = (on: boolean) => cx("inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-medium transition-colors", on ? "bg-raised font-semibold text-mist shadow-[inset_0_0_0_1px_var(--color-line)]" : "text-signal hover:text-mist");

  return (
    <div lang={lang}>
      <PageHeader
        title={t("fp_title")} sub={t("fp_count", tables.length)}
        actions={<>
          <div role="group" aria-label={t("language")} className="flex">{(["en", "sw"] as const).map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)} className={cx("min-h-11 min-w-11 rounded-lg px-2 text-sm font-medium", l === lang ? "text-teal-hi underline underline-offset-4" : "text-signal hover:text-mist")}>{l === "en" ? "English" : "Kiswahili"}</button>)}</div>
          {!draft && <Button onClick={() => { setList(!list); setSel(null); }}>{t(list ? "fp_plan" : "fp_list")}</Button>}
          {!draft && boss && !list && <Button variant="primary" className="fp-metal" onClick={() => { setDraft({ rows: {}, gone: [] }); setSel(null); setOnly(null); setNote(null); }}>{t("fp_edit")}</Button>}
        </>}
      />
      {list && !draft ? <List tables={tables} boss={boss} now={now} /> : (
        <div className="white flex h-[max(30rem,calc(100dvh-8.5rem))] flex-col overflow-hidden rounded-2xl border border-line">
          {draft && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-3 py-2 sm:px-4">
              <p className="font-semibold">{t("fp_editing")}</p>
              <p role="status" className={cx("text-sm", dirty || auto ? "font-medium text-warn" : "text-signal")}>{dirty ? t("fp_unsaved", changes) : auto ? t("fp_auto_unsaved") : t("fp_saved_all")}</p>
              <div className="ml-auto flex gap-2"><Button onClick={quit} disabled={busy}>{t("action_cancel")}</Button><Button variant="primary" className="fp-metal" busy={busy} disabled={!dirty && !auto} onClick={save}>{t(busy ? "fp_saving" : "fp_save")}</Button></div>
            </div>
          )}
          {err && <div className="border-b border-line p-2"><Notice tone="crit">{err}</Notice></div>}
          <div className="flex flex-wrap items-center justify-between gap-x-4 border-b border-line px-2 sm:px-3">
            {zones.length > 1 ? <div role="tablist" aria-label={t("fp_areas")} className="flex overflow-x-auto py-1.5">{zones.map((z) => { const n = tables.filter((x) => zoneOf(x) === z), used = n.filter((x) => (now.get(x.id) ?? FREE).status !== "free").length; return <button key={z} type="button" role="tab" aria-selected={z === at} onClick={() => { setZone(z); setSel(null); }} className={TAB(z === at)}>{areaName(z)}<span className="tnum font-normal text-signal">{used}/{n.length}</span></button>; })}</div>
              : <p className="px-2 py-3 text-sm font-semibold">{areaName(at)}</p>}
            {!draft && here.length > 0 && (
              // The legend is the summary too. Pressing a state dims the other tables.
              <div role="group" aria-label={t("fp_status")} className="flex flex-wrap items-center py-1.5">
                {(["free", "occupied", "billing", "ready"] as const).map((f) => (f !== "ready" || count("ready") > 0) && (
                  <button key={f} type="button" aria-pressed={only === f} title={t("fp_hidden", t(`fp_${f}`))} onClick={() => setOnly(only === f ? null : f)} className={cx("inline-flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-sm", only === f ? "bg-raised shadow-[inset_0_0_0_1px_var(--color-line)]" : "hover:bg-raised")}>
                    <StateIcon is={f} />{t(`fp_${f}`)}<span className="tnum font-semibold">{count(f)}</span></button>
                ))}
                {value > 0 && <p className="px-2.5 text-sm text-signal">{t("fp_open_value")} <span className="tnum font-semibold text-mist">{formatTzs(value)}</span></p>}
              </div>
            )}
          </div>
          <div className={cx("min-h-0 flex-1", draft && "flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_19rem]")}>
            <div className="relative h-full min-h-0 flex-1">
              {here.length === 0 ? <div className="grid h-full place-items-center content-center gap-4 bg-raised p-6 text-center text-signal"><p>{t(tables.length ? "fp_none_zone" : draft || !boss ? "fp_none" : "fp_none_edit")}</p>{boss && !draft && <Button variant="primary" className="fp-metal" onClick={() => setDraft({ rows: {}, gone: [] })}>{t("fp_edit")}</Button>}</div> : (
                <FloorCanvas
                  key={at} tables={here} now={now} clock={clock} label={t("fp_plan_label", areaName(at))} selected={sel} onSelect={setSel} only={only}
                  edit={draft ? { locked, bad: (id) => { const x = here.find((y) => y.id === id)!; return !!wrong(x) || (!!draft.rows[id] && onTop(x)); }, onMove: put, onTurn: turn, onRefuse: () => setNote(t("fp_overlap")) } : undefined}
                  panel={!draft && chosen && zoneOf(chosen) === at ? <TablePanel key={chosen.id} table={chosen} now={now.get(chosen.id) ?? FREE} clock={clock} staff={s.staff} business={s.business!} canSell={boss} onClose={() => setSel(null)} /> : undefined}
                />
              )}
              {note && <p role="status" className="fp-glass absolute inset-x-0 top-3 z-30 mx-auto w-fit rounded-xl px-4 py-2.5 text-sm font-medium">{note}</p>}
            </div>
            {draft && (
              <aside className="max-h-[50%] shrink-0 space-y-4 overflow-y-auto border-t border-line p-4 lg:max-h-none lg:border-t-0 lg:border-l">
                <Button className="w-full" onClick={add}>{t("fp_add")}</Button>
                {!chosen ? <p className="text-sm text-signal">{t("fp_pick")}</p>
                  : locked(chosen.id) ? <Notice><strong className="block">{t("fp_details", chosen.name)}</strong>{t("fp_locked_text", chosen.name)}</Notice>
                  : <Inspector key={chosen.id} x={chosen} zones={zones.filter(Boolean)} error={wrong(chosen)} onChange={(p) => { change(chosen, p); if ("zone" in p) setZone(p.zone ?? ""); }} onTurn={() => turn(chosen.id)} onRemove={() => { setDraft((d) => { if (!d) return d; const rows = { ...d.rows }; delete rows[chosen.id]; return { rows, gone: before.has(chosen.id) ? [...d.gone, chosen.id] : d.gone }; }); setSel(null); }} />}
              </aside>
            )}
          </div>
          {!draft && auto && boss && here.length > 0 && <p className="border-t border-line px-4 py-2 text-xs text-signal">{t("fp_auto")}</p>}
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

/** The same tables as rows, for a long list or a screen reader. Changes here save at once, as before. */
function List({ tables, boss, now }: { tables: Placed[]; boss: boolean; now: ReturnType<typeof tablesNow> }) {
  const t = useT(), [edit, setEdit] = useState<Partial<Table> | null>(null), [del, setDel] = useState<Table | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  async function remove() {
    if (!del) return;
    setBusy(true); setErr(null);
    try { await api(`/tables/${del.id}`, { method: "DELETE" }); setDel(null); } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  }
  const TH = "px-4 py-2.5 font-medium";
  return (
    <>
      {boss && <div className="mb-3 flex justify-end"><Button variant="primary" className="fp-metal" onClick={() => setEdit({ seats: 4 })}>{t("fp_add")}</Button></div>}
      {tables.length === 0 ? <Empty>{t("fp_none")}</Empty> : (
        <div className="white overflow-x-auto rounded-2xl border border-line">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-signal"><tr><th scope="col" className={TH}>{t("fp_col_name")}</th><th scope="col" className={TH}>{t("fp_area")}</th><th scope="col" className={TH}>{t("fp_seats")}</th><th scope="col" className={TH}>{t("fp_col_status")}</th>{boss && <th scope="col" className={TH}><span className="sr-only">{t("fp_col_actions")}</span></th>}</tr></thead>
            <tbody className="divide-y divide-line">
              {[...tables].sort((a, b) => zoneOf(a).localeCompare(zoneOf(b))).map((x) => { const is = now.get(x.id) ?? FREE; return (
                <tr key={x.id}>
                  <td className="px-4 py-2.5 font-medium">{x.name}</td><td className="px-4 py-2.5 text-signal">{x.zone || "—"}</td><td className="tnum px-4 py-2.5">{x.seats}</td>
                  <td className="px-4 py-2.5"><span className="inline-flex items-center gap-1.5 whitespace-nowrap"><StateIcon is={is.status} />{t(`fp_${is.status}`)}</span></td>
                  {boss && <td className="px-4 py-1.5 text-right whitespace-nowrap">{is.status === "free" ? <><Button variant="ghost" onClick={() => setEdit(x)}>{t("fp_change")}</Button><Button variant="ghost" onClick={() => setDel(x)}>{t("fp_remove")}</Button></> : <span className="inline-flex min-h-11 items-center gap-1.5 text-signal"><StateIcon is="lock" />{t("fp_locked")}</span>}</td>}
                </tr>); })}
            </tbody>
          </table>
        </div>
      )}
      {edit && <TableForm initial={edit} onClose={() => setEdit(null)} />}
      {del && <Confirm title={t("fp_remove")} message={t("fp_remove_now", del.name)} action={t("fp_remove")} busy={busy} error={err} onConfirm={remove} onClose={() => { setDel(null); setErr(null); }} />}
    </>
  );
}

function TableForm({ initial, onClose }: { initial: Partial<Table>; onClose: () => void }) {
  const t = useT(), [name, setName] = useState(initial.name ?? ""), [seats, setSeats] = useState(String(initial.seats ?? 4)), [zone, setZone] = useState(initial.zone ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({}), [formErr, setFormErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {}, n = Number(seats);
    if (!name.trim()) er.name = t("fp_name_missing");
    if (!Number.isInteger(n) || n < 1 || n > 200) er.seats = t("fp_seats_bad");
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true); setFormErr(null);
    // A table that changes area keeps no place from the old one.
    const moved = initial.id && zone.trim() !== (initial.zone ?? "") ? { x: null, y: null } : {};
    try { await api(`/tables/${initial.id ?? uuid()}`, { method: "PUT", body: { name: name.trim(), seats: n, ...(zone.trim() ? { zone: zone.trim() } : {}), active: true, ...moved } }); onClose(); }
    catch (x) { setFormErr(errMsg(x)); setBusy(false); }
  }
  return (
    <Modal title={t(initial.id ? "fp_change" : "fp_add")} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        <Field label={t("fp_name")} error={errors.name}>{(id, d) => <Input id={id} aria-describedby={d} value={name} onChange={(e) => setName(e.target.value)} maxLength={30} autoFocus />}</Field>
        <Field label={t("fp_seats")} error={errors.seats}>{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" value={seats} onChange={(e) => setSeats(e.target.value.replace(/\D/g, ""))} />}</Field>
        <Field label={t("fp_area")} hint={t("fp_area_hint")}>{(id, d) => <Input id={id} aria-describedby={d} value={zone} onChange={(e) => setZone(e.target.value)} maxLength={40} />}</Field>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>{t("action_save")}</Button><Button onClick={onClose}>{t("action_cancel")}</Button></div>
      </form>
    </Modal>
  );
}
