"use client";
// The same tables, states and actions as the floor, as rows: quicker on a small screen, and for comparing open bills.
import { useState, type FormEvent } from "react";
import { api, errMsg, uuid } from "@/lib/client";
import type { Placed } from "@/lib/floor";
import { formatTzs } from "@/lib/money";
import type { Business, Staff, Table } from "@/lib/types";
import { useAge, useT } from "../pos/kit";
import { Sheet } from "../sheet";
import { Button, Confirm, cx, Field, Input, Modal, Notice } from "../ui";
import { TablePanel, till } from "./panel";
import { FREE, StateIcon, type TableNow, type TableStatus } from "./state";

type Sort = "name" | "time" | "bill";
const plain = (s: string) => s.toLowerCase().trim();

export function TableList({ tables, now, clock, only, staff, business, canSell, boss, areaName }: { tables: Placed[]; now: Map<string, TableNow>; clock: number; only: TableStatus | "ready" | null; staff: Staff[]; business: Business; canSell: boolean; boss: boolean; areaName: (z: string) => string }) {
  const t = useT(), age = useAge(), [q, setQ] = useState(""), [sort, setSort] = useState<Sort>("name"), [open, setOpen] = useState<string | null>(null), [manage, setManage] = useState(false);
  const [edit, setEdit] = useState<Partial<Table> | null>(null), [del, setDel] = useState<Table | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null);
  async function remove() {
    if (!del) return;
    setBusy(true); setErr(null);
    try { await api(`/tables/${del.id}`, { method: "DELETE" }); setDel(null); } catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  }
  const of = (x: Table) => now.get(x.id) ?? FREE, zone = (x: Table) => x.zone ?? "";
  const rows = tables.filter((x) => { const n = of(x); return (!only || (only === "ready" ? n.ready > 0 : n.status === only)) && (!plain(q) || plain(x.name).includes(plain(q)) || plain(zone(x)).includes(plain(q)) || n.orders.some((o) => String(o.number) === plain(q).replace(/^#/, ""))); })
    .sort((a, b) => (sort === "bill" ? of(b).total - of(a).total : sort === "time" ? (of(a).since ?? Infinity) - (of(b).since ?? Infinity) : 0) || (zone(a) ? 0 : 1) - (zone(b) ? 0 : 1) || zone(a).localeCompare(zone(b)) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const chosen = tables.find((x) => x.id === open);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-2 sm:px-3">
        <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("fp_find")} aria-label={t("fp_find")} className="min-w-40 flex-1 bg-surface sm:max-w-72" />
        <label className="flex items-center gap-2 text-sm text-signal">{t("fp_sort")}<select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="min-h-11 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-mist"><option value="name">{t("fp_col_name")}</option><option value="time">{t("fp_show_time")}</option><option value="bill">{t("fp_show_bill")}</option></select></label>
        {boss && <div className="ml-auto flex gap-2">{manage && <Button onClick={() => setEdit({ seats: 4 })}>{t("fp_add")}</Button>}<Button aria-pressed={manage} onClick={() => setManage(!manage)}>{t(manage ? "fp_done" : "fp_manage")}</Button></div>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {!rows.length ? <p role="status" className="grid min-h-60 place-items-center p-6 text-center text-signal">{t(tables.length ? "fp_no_match" : boss ? "fp_none_edit" : "fp_none")}</p> : (
          <ul className="divide-y divide-line">{rows.map((x) => {
            const is = of(x), many = is.orders.length > 1, one = is.orders[0], pay = is.status === "billing" && !many && business.modules.includes("counter");
            const act = !canSell ? null : !one ? [till({ table: x.id }), "fp_start"] as const : many ? null : pay ? [till({ pay: one.id }), "fp_take_payment"] as const : [till({ order: one.id, table: x.id }), "fp_open_order"] as const;
            return (
              <li key={x.id} data-row={x.name} className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-3 py-2 hover:bg-raised sm:grid-cols-[minmax(7rem,1fr)_minmax(8rem,1fr)_6rem_8rem_12rem] sm:px-5">
                <div className="min-w-0"><h2 className="truncate text-lg font-semibold"><button type="button" onClick={() => setOpen(x.id)} className="text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-teal-hi">{x.name}</button></h2><p className="truncate text-sm text-signal">{areaName(zone(x))} · {t("seats", x.seats)}</p></div>
                <p className={cx("order-3 flex flex-wrap items-center gap-x-3 text-sm font-medium sm:order-none", is.status === "billing" ? "text-warn" : is.status === "occupied" ? "text-teal-hi" : "text-signal")}><span className="inline-flex items-center gap-1.5"><StateIcon is={is.status} />{t(`fp_${is.status}`)}</span>{is.ready > 0 && <span className="inline-flex items-center gap-1.5 text-teal-hi"><StateIcon is="ready" />{t("badge_ready", is.ready)}</span>}</p>
                <p className="fig order-4 text-right text-sm text-signal sm:order-none sm:text-left">{is.since && clock ? age(clock - is.since) : ""}</p>
                <p className="fig order-5 text-sm font-semibold sm:order-none sm:text-right">{is.orders.length ? formatTzs(is.total) : ""}{many && <span className="block font-sans text-xs font-normal text-signal">{t("checks", is.orders.length)}</span>}</p>
                <div className="relative z-[1] row-span-2 justify-self-end sm:row-span-1">
                  {manage ? (is.status === "free" ? <span className="flex"><Button variant="ghost" className="px-3" onClick={() => setEdit(x)}>{t("fp_change")}</Button><Button variant="ghost" className="px-3 text-crit" onClick={() => setDel(x)}>{t("fp_remove")}</Button></span> : <span className="inline-flex min-h-11 items-center gap-1.5 text-sm text-signal"><StateIcon is="lock" />{t("fp_locked")}</span>)
                    : act ? <a href={act[0]} className={cx("inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold whitespace-nowrap", one ? "fp-metal" : "border border-line bg-surface text-teal-hi hover:border-teal")}>{t(act[1])}</a>
                    : many && canSell ? <Button variant="primary" className="fp-metal" onClick={() => setOpen(x.id)}>{t("fp_choose_check")}</Button> : null}
                </div>
              </li>
            );
          })}</ul>
        )}
      </div>
      {chosen && <Sheet bare label={t("fp_details", chosen.name)} onClose={() => setOpen(null)}><TablePanel table={chosen} now={of(chosen)} clock={clock} staff={staff} business={business} canSell={canSell} onClose={() => setOpen(null)} /></Sheet>}
      {edit && <TableForm initial={edit} onClose={() => setEdit(null)} />}
      {del && <Confirm title={t("fp_remove")} message={t("fp_remove_now", del.name)} action={t("fp_remove")} busy={busy} error={err} onConfirm={remove} onClose={() => { setDel(null); setErr(null); }} />}
    </div>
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
