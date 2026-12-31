"use client";
import "../delivery.css";
import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { eatDayStart, uuid } from "@/lib/client";
import { formatTzs, vatOf } from "@/lib/money";
import { isShortLink, metres, onMap, placeIn } from "@/lib/place";
import { deliveriesOf, minutesLeft, ridersNow, STAGES, stageOf, toCollect, type RiderNow } from "@/lib/pos/delivery";
import { active, cart, isManager, type CartLine } from "@/lib/pos/ops";
import { slipText } from "@/lib/pos/receipt";
import type { Order, Place, RiderPlace } from "@/lib/types";
import { DishPic, DishThumb } from "../dish";
import { GoogleMap, type Pin } from "../google-map";
import { useNow } from "../store";
import { Button, cx, Modal } from "../ui";
import { Composer, TotalRows } from "./composer";
import { AskText, BIG, Chip, engine, Icon, INPUT, Note, Say, useAge, useKept, usePos, useRun, useT } from "./kit";
import { ReceiptBox, share } from "./pay";

interface Draft { step: 1 | 2; name: string; phone: string; area: string; address: string; note: string; minutes: number; place: Place | null; lines: CartLine[] }
const EMPTY: Draft = { step: 1, name: "", phone: "", area: "", address: "", note: "", minutes: 45, place: null, lines: [] };
const MINUTES = [30, 45, 60, 90], STALE = 90_000;
const clock = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(11, 16);
const isFood = (o: Order, business: string) => active(o).filter((i) => i.productId !== business);
const LINK = "inline-flex min-h-11 items-center font-medium text-teal-hi underline underline-offset-4";

/** Where the riders' phones are. Asked again every ten seconds while this screen is in view; the till works the same without it. */
function usePlaces() {
  const live = usePos().conn === "live", [p, setP] = useState<{ mapsKey?: string; skew: number; riders: RiderPlace[] } | null>(null);
  useEffect(() => {
    if (!live) return;
    let off = false;
    const ask = async () => { if (document.hidden) return; const r = await engine().places(); if (r && !off) setP({ mapsKey: r.mapsKey, skew: r.now - Date.now(), riders: r.riders }); };
    void ask(); const id = setInterval(ask, 10_000); document.addEventListener("visibilitychange", ask);
    return () => { off = true; clearInterval(id); document.removeEventListener("visibilitychange", ask); };
  }, [live]);
  return p;
}
type Places = ReturnType<typeof usePlaces>;

export function Deliveries({ onPay }: { onPay: (id: string) => void }) {
  const t = useT(), v = usePos(), now = useNow() + v.skew, b = v.business!, setup = b.delivery, places = usePlaces(), boss = isManager(v.me!.role);
  const [open, setOpen] = useState<string | null>(null), [q, setQ] = useState(""), [map, setMap] = useState(false), [draft, setDraft] = useKept<Draft | null>("delivery", null), [link, setLink] = useState<RiderNow | null>(null);
  const list = deliveriesOf(v.orders, eatDayStart(now)), riders = ridersNow(setup?.riders ?? [], list), find = q.trim().toLowerCase().replace(/^#/, "");
  const hit = (o: Order) => !find || String(o.number) === find || [o.customerName, o.delivery!.area, o.delivery!.phone, o.delivery!.riderName].join(" ").toLowerCase().includes(find);
  const shown = list.find((o) => o.id === open);
  if (!setup && !list.length) return (
    <div className="mx-auto grid max-w-md flex-1 content-center justify-items-center gap-3 p-6 text-center">
      <h2 className="text-xl font-semibold">{t("dl_not_set")}</h2><p className="text-signal">{t(boss ? "dl_not_set_boss" : "dl_not_set_staff")}</p>
      {boss && <a href="/settings#deliveries" className={LINK}>{t("dl_open_settings")}</a>}
    </div>
  );
  if (draft && setup) return <NewDelivery d={draft} set={setDraft} mapsKey={places?.mapsKey} onDone={(id) => { setDraft(null); if (id) setOpen(id); }} />;
  return (
    <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1">
      <div className={cx("min-h-0 flex-1 overflow-y-auto overscroll-contain p-3", (shown || map) && "hidden min-[800px]:block")}>
        <div className="mb-3 flex gap-2">{setup && <Button variant="primary" className="min-h-13 flex-1" onClick={() => setDraft(EMPTY)}><Icon d="plus" className="size-5" />{t("dl_new")}</Button>}
          <Button className="min-h-13 min-[800px]:hidden" onClick={() => setMap(true)}>{t("dl_map")}</Button></div>
        <ul className="mb-3 divide-y divide-line rounded-2xl border border-line bg-surface">{riders.map((r) => <RiderRow key={r.id} r={r} at={places?.riders.find((x) => x.id === r.id)} skew={places?.skew ?? 0} onLink={r.gone ? undefined : () => setLink(r)} />)}</ul>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("dl_find")} aria-label={t("dl_find")} className={INPUT} />
        {!list.some(hit) && <Note>{t("dl_none")}</Note>}
        {STAGES.map((s) => {
          const mine = list.filter((o) => stageOf(o) === s && hit(o)).sort((x, y) => (s === "done" ? (y.delivery!.doneAt ?? 0) - (x.delivery!.doneAt ?? 0) : (x.delivery!.dueAt ?? x.createdAt) - (y.delivery!.dueAt ?? y.createdAt)));
          return mine.length > 0 && <section key={s}><h2 className="mt-5 mb-2 flex gap-2 font-semibold">{t(`dl_${s}`)}<span className="tnum font-normal text-signal">{mine.length}</span></h2>
            <ul className="space-y-2">{mine.map((o) => <Card key={o.id} o={o} now={now} on={o.id === open} business={b.id} onClick={() => setOpen(o.id)} />)}</ul></section>;
        })}
      </div>
      <div className={cx("min-h-0 min-w-0 flex-[1.35] overflow-y-auto overscroll-contain min-[800px]:border-l min-[800px]:border-line", !shown && !map && "hidden min-[800px]:block")}>
        {shown ? <Detail key={shown.id} o={shown} now={now} riders={riders} places={places} onBack={() => setOpen(null)} onPay={() => onPay(shown.id)} />
          : <div className="flex h-full min-h-80 flex-col"><div className="flex min-h-13 items-center gap-1 px-3"><button type="button" onClick={() => setMap(false)} className="flex min-h-12 items-center gap-1 pr-3 font-medium text-teal-hi min-[800px]:hidden"><Icon d="back" />{t("action_back")}</button><h2 className="font-semibold">{t("dl_map_all")}</h2></div>
            <AreaMap places={places} orders={list.filter((o) => stageOf(o) !== "done")} riders={riders} onOrder={(id) => { setOpen(id); setMap(false); }} className="flex-1" /></div>}
      </div>
      {link && <LinkBox r={link} onClose={() => setLink(null)} />}
    </div>
  );
}

/** The customers and the riders on Google's map. Without a key: the same places as links into Google Maps. */
function AreaMap({ places, orders, riders, onOrder, className }: { places: Places; orders: Order[]; riders: RiderNow[]; onOrder?: (id: string) => void; className?: string }) {
  const t = useT(), age = useAge(), tick = useNow(), minute = Math.floor(tick / 30_000);
  const pins = useMemo<Pin[]>(() => [
    ...orders.filter((o) => o.delivery!.lat !== undefined).map((o) => ({ id: o.id, kind: "stop" as const, lat: o.delivery!.lat!, lng: o.delivery!.lng!, label: String(o.number || "–"), title: `${o.customerName ?? ""}, ${o.delivery!.area}` })),
    ...(places?.riders ?? []).flatMap((p) => { const r = riders.find((x) => x.id === p.id); return r ? [{ id: `r${p.id}`, kind: "rider" as const, lat: p.lat, lng: p.lng, label: r.name.slice(0, 1).toUpperCase(), title: r.name, faint: minute * 30_000 + places!.skew - p.at > STALE }] : []; }),
  ], [orders, places, riders, minute]);
  if (places?.mapsKey) return <GoogleMap mapsKey={places.mapsKey} pins={pins} label={t("dl_map")} onPin={(id) => { if (!id.startsWith("r")) onOrder?.(id); }} className={className} />;
  return (
    <div className={cx("overflow-y-auto bg-raised p-5", className)}>
      {places && <><p className="font-semibold">{t("dl_map_off")}</p><p className="text-sm text-signal">{t("dl_map_off_hint")}</p></>}
      <ul className="mt-2">{pins.map((p) => <li key={p.id}><a href={onMap(p)} target="_blank" rel="noopener" className={LINK}>{p.title}{p.kind === "rider" && `, ${age(tick + places!.skew - places!.riders.find((r) => `r${r.id}` === p.id)!.at)}`}</a></li>)}</ul>
    </div>
  );
}

const Face = ({ name, busy }: { name: string; busy: boolean }) => <span aria-hidden="true" className={cx("grid size-11 shrink-0 place-items-center rounded-full text-lg font-semibold", busy ? "bg-teal text-on-accent" : "bg-raised text-mist")}>{name.slice(0, 1).toUpperCase()}</span>;
function RiderRow({ r, at, skew, onLink }: { r: RiderNow; at?: RiderPlace; skew: number; onLink?: () => void }) {
  const t = useT(), age = useAge(), now = useNow() + skew, ms = at && now - at.at;
  return (
    <li className="flex items-center gap-3 px-3.5 py-2.5">
      <Face name={r.name} busy={r.out.length > 0} />
      <div className="min-w-0 flex-1 leading-snug"><p className="font-semibold">{r.name}</p>
        <p className="text-sm text-signal">{r.gone ? t("dl_gone") : r.out.length ? t("dl_carrying", [...new Set(r.out.map((o) => o.delivery!.area))].join(", ")) : t("dl_here")}</p>
        {(r.out.length > 0 || at) && !r.gone && <p className={cx("text-sm", at && ms! < STALE ? "text-teal-hi" : "text-signal")}>{at ? `GPS: ${ms! < STALE ? t("dl_seen_now") : t("dl_seen", age(ms!))}` : t("dl_no_gps")}</p>}</div>
      <div className="flex flex-col items-end">{r.owes > 0 && <span className="tnum text-sm font-semibold whitespace-nowrap text-warn">{t("dl_has", formatTzs(r.owes))}</span>}
        {onLink && <button type="button" onClick={onLink} className={cx(LINK, "text-sm")}>{t("dl_link_make")}</button>}</div>
    </li>
  );
}
function LinkBox({ r, onClose }: { r: RiderNow; onClose: () => void }) {
  const t = useT(), say = useContext(Say), [url, setUrl] = useState(""), [busy, setBusy] = useState(false);
  const make = async () => { setBusy(true); const p = await engine().riderLink(r.id); setBusy(false); if (p) setUrl(location.origin + p); else say(t("dl_link_failed"), true); };
  return (
    <Modal title={t("dl_link", r.name)} onClose={onClose}>
      <p className="mb-4 text-signal">{t("dl_link_text", r.name)}</p>
      {url ? <><p className="mb-3 rounded-xl border border-line bg-raised p-3 text-sm break-all select-all">{url}</p><Button variant="primary" className={BIG} onClick={() => share(t("dl_link_msg", r.name, url), t("rd_title"), () => say(t("copied")))}><Icon d="share" className="size-5" />{t("dl_link_share")}</Button></>
        : <Button variant="primary" className={BIG} busy={busy} onClick={make}>{t("dl_link_new")}</Button>}
    </Modal>
  );
}

function Left({ o, now }: { o: Order; now: number }) {
  const t = useT(), m = minutesLeft(o, now);
  return m === undefined ? null : <span className={cx("tnum shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold whitespace-nowrap", m < 0 ? "bg-crit/15 text-crit" : m <= 10 ? "bg-warn/15 text-warn" : "bg-teal/15 text-teal-hi")}>{t(m < 0 ? "dl_late" : "dl_left", Math.abs(m))}</span>;
}
const Paid = ({ o }: { o: Order }) => { const t = useT(), due = toCollect(o); return <span className={cx("text-sm font-semibold", due ? "text-warn" : "text-teal-hi")}>{t(due ? "dl_collect" : "dl_paid")}</span>; };

function Card({ o, now, on, business, onClick }: { o: Order; now: number; on: boolean; business: string; onClick: () => void }) {
  const t = useT(), d = o.delivery!, food = isFood(o, business);
  return (
    <li className="dl-card">
      <button type="button" onClick={onClick} aria-pressed={on} className={cx("flex w-full items-center gap-3 rounded-2xl border p-3 text-left", on ? "border-teal bg-teal/15" : "border-line bg-surface")}>
        <DishThumb line={food[0] ?? { productId: "", name: "" }} among={food} className="size-16 self-start" />
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="flex items-center justify-between gap-2"><span className="min-w-0 text-lg leading-snug font-semibold break-words">{o.customerName}</span><Left o={o} now={now} /></span>
          <span className="block truncate text-sm">{food.map((i) => `${i.qty}× ${i.name}`).join(", ")}</span>
          <span className="flex items-baseline justify-between gap-2 text-sm text-signal"><span>{[o.number ? t("order_short", o.number) : t("pending_sync"), d.area, d.riderName].filter(Boolean).join(" · ")}</span><span className="tnum text-base font-semibold whitespace-nowrap text-mist">{formatTzs(o.total)}</span></span>
          <Paid o={o} />
        </span>
      </button>
    </li>
  );
}

function Detail({ o, now, riders, places, onBack, onPay }: { o: Order; now: number; riders: RiderNow[]; places: Places; onBack: () => void; onPay: () => void }) {
  const t = useT(), v = usePos(), run = useRun(), say = useContext(Say), b = v.business!, d = o.delivery!, s = stageOf(o), food = isFood(o, b.id), due = toCollect(o), e = engine();
  const [who, setWho] = useState(d.riderId ?? riders.find((r) => !r.gone && !r.out.length)?.id ?? null), [early, setEarly] = useState(false), [edit, setEdit] = useState(false), [stop, setStop] = useState(false);
  const here = places?.riders.find((r) => r.id === d.riderId), at: Place | null = d.lat === undefined ? null : { lat: d.lat, lng: d.lng! }, far = here && at && s === "out" ? metres(here, at) : null, able = riders.filter((r) => !r.gone), chosen = able.find((r) => r.id === who);
  const one = useMemo(() => [o], [o]), theirs = useMemo(() => riders.filter((r) => r.id === d.riderId), [riders, d.riderId]), only = useMemo(() => places && { ...places, riders: places.riders.filter((r) => r.id === d.riderId) }, [places, d.riderId]);
  const photos = [...food].sort((x, y) => y.unitPrice - x.unitPrice).slice(0, 3), row = "flex justify-between gap-4 py-2.5", send = s === "ready" || early;
  return (
    <article className="flex min-h-full flex-col">
      <button type="button" onClick={onBack} className="flex min-h-12 items-center gap-1 self-start px-3 font-medium text-teal-hi"><Icon d="back" />{t("dl_map_all")}</button>
      {s === "out" && (at || here) ? <AreaMap places={only} orders={one} riders={theirs} className="h-72 shrink-0" />
        : <div className="dl-dishes shrink-0">{photos.map((i) => <DishPic key={i.id} productId={i.productId} name={i.name} />)}</div>}
      <div className="flex-1 space-y-4 p-4">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="text-2xl font-semibold break-words">{o.customerName}</h2><p className="text-signal">{o.number ? t("order_short", o.number) : t("pending_sync")} · {d.area}</p></div><Left o={o} now={now} /></div>
        <ol className="grid grid-cols-4 gap-1.5 text-sm text-signal">{STAGES.map((x, i) => { const k = STAGES.indexOf(s); return <li key={x} aria-current={i === k ? "step" : undefined} className={cx(i === k && "font-semibold text-mist")}><div className={cx("dl-step mb-1.5", i < k || s === "done" ? "ok" : i === k && "on")} />{t(`dl_${x}`)}</li>; })}</ol>
        {far !== null && <p className="font-medium">{t("dl_far", far < 1000 ? `${far} m` : `${(far / 1000).toFixed(1)} km`)}</p>}
        <div className="grid gap-x-8 gap-y-4 min-[1100px]:grid-cols-[1.2fr_1fr]">
          <section><h3 className="font-semibold">{t("dl_order")}</h3>
            <ul className="mb-3 divide-y divide-line">{food.map((i) => <li key={i.id} className="flex items-center gap-3 py-2"><DishThumb line={i} among={food} className="size-14" /><div className="min-w-0 flex-1"><p className="font-medium"><span className="tnum text-teal-hi">{i.qty}×</span> {i.name}</p>{i.note && <p className="text-sm text-warn">{i.note}</p>}</div><span className="tnum font-medium">{formatTzs(i.unitPrice * i.qty)}</span></li>)}</ul>
            {o.note && <p className="mb-3 rounded-xl bg-warn/10 px-3 py-2 text-warn">{o.note}</p>}
            {active(o).filter((i) => i.productId === b.id).map((i) => <p key={i.id} className="flex justify-between gap-3 text-sm text-signal"><span>{t("dl_fee")}, {d.area}</span><span className="tnum">{formatTzs(i.unitPrice)}</span></p>)}
            <TotalRows o={o} /></section>
          <section><h3 className="font-semibold">{t("dl_customer")}</h3>
            <dl className="divide-y divide-line">
              <div className={row}><dt className="text-signal">{t("dl_phone")}</dt><dd><a href={`tel:${d.phone.replace(/[^\d+]/g, "")}`} className={LINK}>{d.phone}</a></dd></div>
              <div className={row}><dt className="shrink-0 text-signal">{t("dl_address")}</dt><dd className="text-right break-words">{d.address || "–"}</dd></div>
              <div className={row}><dt className="text-signal">{t("dl_place")}</dt><dd className="text-right">{at ? <a href={onMap(at)} target="_blank" rel="noopener" className={LINK}>{t("dl_place_see")}</a> : t("dl_no_place")}</dd></div>
              {d.dueAt && <div className={row}><dt className="text-signal">{t("dl_promised")}</dt><dd className="tnum">{clock(d.dueAt)}</dd></div>}
              {d.riderName && <div className={row}><dt className="text-signal">{t("dl_rider")}</dt><dd>{d.riderName}</dd></div>}
              <div className={row}><dt className="text-signal">{t("dl_collect")}</dt><dd className="tnum">{due ? formatTzs(due) : <Paid o={o} />}</dd></div>
            </dl>
            <div className="mt-2 flex flex-wrap gap-2"><Button className="min-h-12" onClick={() => setEdit(true)}>{t("dl_details")}</Button><Button className="min-h-12" onClick={() => share(slipText(b, o, t), o.customerName ?? "", () => say(t("copied")))}><Icon d="share" className="size-5" />{t("dl_share")}</Button></div></section>
        </div>
        {o.status === "paid" && <ReceiptBox o={o} staff={o.staffName} />}
      </div>
      <div className="sticky bottom-0 space-y-3 border-t border-line bg-surface p-4">
        {s === "cook" && !early && <><p className="text-signal">{t("dl_early")}</p><Button className={BIG} onClick={() => setEarly(true)}>{t("dl_early_go")}</Button></>}
        {send && s !== "out" && s !== "done" && <>
          <fieldset><legend className="mb-2 font-semibold">{t("dl_who")}</legend><div className="flex flex-wrap gap-2">{able.map((r) => <button key={r.id} type="button" aria-pressed={r.id === who} onClick={() => setWho(r.id)} className={cx("flex min-h-15 min-w-36 flex-1 items-center gap-2.5 rounded-xl border px-3 text-left", r.id === who ? "border-teal bg-teal/20" : "border-line")}><Face name={r.name} busy={r.id === who} /><span className="leading-tight"><span className="block font-semibold">{r.name}</span><span className="text-sm text-signal">{r.out.length ? t("dl_out") : t("dl_here")}</span></span></button>)}</div>
            {!able.length && <a href="/settings#deliveries" className={LINK}>{t("dl_not_set_boss")}</a>}</fieldset>
          <Button variant="primary" className={BIG} disabled={!chosen} onClick={() => { if (run(() => e.deliver(o.id, { step: "out", riderId: chosen!.id }))) setEarly(false); }}>{chosen ? t("dl_send_out", chosen.name) : t("dl_pick_rider")}</Button></>}
        {s === "out" && <div className="flex gap-2"><Button variant="primary" className={BIG} onClick={() => run(() => e.deliver(o.id, { step: "done" }))}>{t("dl_arrived")}</Button><Button className="min-h-14 shrink-0" onClick={() => run(() => e.deliver(o.id, { step: "waiting" }))}>{t("dl_came_back")}</Button></div>}
        {s === "done" && (due ? <div className="flex gap-2"><Button variant="primary" className={BIG} onClick={onPay}>{t("dl_take", formatTzs(due), d.riderName ?? "")}</Button><Button className="min-h-14 shrink-0" onClick={() => run(() => e.deliver(o.id, { step: "out" }))}>{t("dl_undo")}</Button></div> : <p className="font-semibold text-teal-hi">{t("dl_all_done")}</p>)}
        {s !== "done" && (due > 0 || isManager(v.me!.role)) && o.status !== "paid" && <div className="flex flex-wrap gap-2">{due > 0 && <Button className="min-h-12 flex-1" onClick={onPay}>{t("dl_take_now")}</Button>}{isManager(v.me!.role) && !o.payments.length && <Button className="min-h-12 flex-1 text-crit" onClick={() => setStop(true)}>{t("dl_cancel")}</Button>}</div>}
      </div>
      {edit && <Edit o={o} mapsKey={places?.mapsKey} onClose={() => setEdit(false)} />}
      {stop && <AskText title={t("dl_cancel")} label={t("void_reason_label")} action={t("dl_cancel")} required onSave={(r) => { if (run(() => e.void(o.id, r))) onBack(); }} onClose={() => setStop(false)} />}
    </article>
  );
}

const Label = ({ text, children }: { text: string; children: ReactNode }) => <label className="block space-y-1.5"><span className="text-sm font-medium">{text}</span>{children}</label>;
function PlaceField({ at, set, mapsKey }: { at: Place | null; set: (p: Place | null) => void; mapsKey?: string }) {
  const t = useT(), [text, setText] = useState(""), [pick, setPick] = useState(false), bad = text.trim() && !placeIn(text);
  return (
    <div className="space-y-1.5">
      <Label text={t("dl_place")}><input value={text} onChange={(e) => { setText(e.target.value); const p = placeIn(e.target.value); if (p) set(p); }} placeholder={t("dl_place_hint")} maxLength={2000} autoComplete="off" className={INPUT} /></Label>
      {bad && <p role="alert" className="text-sm text-warn">{t(isShortLink(text) ? "dl_place_short" : "dl_place_bad")}</p>}
      <div className="flex flex-wrap items-center gap-x-4">{at && <><span className="font-medium text-teal-hi">{t("dl_place_ok")}</span><a href={onMap(at)} target="_blank" rel="noopener" className={LINK}>{t("dl_place_see")}</a><button type="button" onClick={() => { set(null); setText(""); }} className={LINK}>{t("dl_place_remove")}</button></>}
        {mapsKey && <button type="button" onClick={() => setPick(true)} className={LINK}>{t("dl_place_pick")}</button>}</div>
      {pick && mapsKey && <Picker mapsKey={mapsKey} start={at} onUse={(p) => { set(p); setText(""); setPick(false); }} onClose={() => setPick(false)} />}
    </div>
  );
}
function Picker({ mapsKey, start, onUse, onClose }: { mapsKey: string; start: Place | null; onUse: (p: Place) => void; onClose: () => void }) {
  const t = useT(), [at, setAt] = useState(start), pins = useMemo<Pin[]>(() => (at ? [{ ...at, id: "x", kind: "stop", label: "", title: t("dl_customer") }] : []), [at, t]);
  return (
    <Modal title={t("dl_place_pick")} onClose={onClose} wide>
      <p className="mb-3 text-signal">{t("dl_place_pick_hint")}</p>
      <GoogleMap mapsKey={mapsKey} pins={pins} label={t("dl_place_pick")} onPick={setAt} className="mb-4 h-[55dvh] rounded-xl" />
      <Button variant="primary" className={BIG} disabled={!at} onClick={() => onUse(at!)}>{t("dl_place_use")}</Button>
    </Modal>
  );
}
function Edit({ o, mapsKey, onClose }: { o: Order; mapsKey?: string; onClose: () => void }) {
  const t = useT(), run = useRun(), d = o.delivery!, was: Place | null = d.lat === undefined ? null : { lat: d.lat, lng: d.lng! };
  const [name, setName] = useState(o.customerName ?? ""), [phone, setPhone] = useState(d.phone), [address, setAddress] = useState(d.address ?? ""), [at, setAt] = useState(was);
  const save = () => { if (run(() => engine().deliver(o.id, { customerName: name.trim(), phone: phone.trim(), address: address.trim(), ...(at?.lat !== was?.lat || at?.lng !== was?.lng ? { place: at } : {}) }))) onClose(); };
  return (
    <Modal title={t("dl_details")} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (name.trim() && phone.trim()) save(); }} className="space-y-4">
        <Label text={t("dl_name")}><input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className={INPUT} /></Label>
        <Label text={t("dl_phone")}><input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} className={INPUT} /></Label>
        <Label text={t("dl_address")}><input value={address} onChange={(e) => setAddress(e.target.value)} maxLength={200} className={INPUT} /></Label>
        <PlaceField at={at} set={setAt} mapsKey={mapsKey} />
        <Button type="submit" variant="primary" className={BIG} disabled={!name.trim() || !phone.trim()}>{t("action_save")}</Button>
      </form>
    </Modal>
  );
}

function NewDelivery({ d, set, mapsKey, onDone }: { d: Draft; set: (d: Draft) => void; mapsKey?: string; onDone: (id?: string) => void }) {
  const t = useT(), v = usePos(), run = useRun(), b = v.business!, areas = b.delivery!.areas, fee = areas.find((a) => a.name === d.area)?.fee, put = (p: Partial<Draft>) => set({ ...d, ...p }), good = d.name.trim() && d.phone.trim() && fee !== undefined;
  const items = cart.lines(d.lines, v.products), food = items.reduce((n, i) => n + i.unitPrice * i.qty, 0), total = food + (fee ?? 0), lines = (l: CartLine[]) => put({ lines: l });
  const send = () => run(() => {
    const id = engine().create({ type: "takeaway", customerName: d.name, note: d.note, items, delivery: { phone: d.phone, area: d.area, address: d.address, minutes: d.minutes, place: d.place ?? undefined } });
    engine().sendToKitchen(id); onDone(id);
  });
  if (d.step === 2 && good) return (
    <Composer lines={items} totals={{ total, subtotal: total, discount: 0, vat: vatOf(total, b.vatRatePercent) }}
      actions={{ add: (p) => lines(cart.add(d.lines, p.id, uuid())), qty: (i, n) => lines(cart.qty(d.lines, i.id, n)), remove: (i) => lines(cart.qty(d.lines, i.id, 0)), note: (i, n) => lines(cart.note(d.lines, i.id, n)) }}
      header={<div className="mb-1 flex items-center justify-between gap-3 border-b border-line pb-2"><div className="min-w-0"><p className="truncate font-semibold">{d.name}</p><p className="text-sm text-signal">{d.area} · {t("dl_fee")} <span className="tnum">{formatTzs(fee)}</span></p></div><Button className="min-h-12 shrink-0" onClick={() => put({ step: 1 })}>{t("dl_back_details")}</Button></div>}
      footer={<Button variant="primary" className={BIG} disabled={!items.length} onClick={send}>{t("dl_send", formatTzs(total))}</Button>} />
  );
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <form onSubmit={(e) => { e.preventDefault(); if (good) put({ step: 2 }); }} className="mx-auto max-w-2xl space-y-5 p-4 pb-8">
        <div className="flex items-center justify-between gap-3"><h2 className="text-2xl font-semibold">{t("dl_new")}</h2><Button variant="ghost" className="min-h-12" onClick={() => onDone()}>{t("action_cancel")}</Button></div>
        <div className="grid gap-4 min-[560px]:grid-cols-2">
          <Label text={t("dl_name")}><input value={d.name} onChange={(e) => put({ name: e.target.value })} maxLength={100} autoComplete="off" className={INPUT} /></Label>
          <Label text={t("dl_phone")}><input type="tel" value={d.phone} onChange={(e) => put({ phone: e.target.value })} maxLength={30} autoComplete="off" className={INPUT} /></Label>
        </div>
        <fieldset><legend className="mb-1.5 text-sm font-medium">{t("dl_area")}</legend><div className="flex flex-wrap gap-2">{areas.map((a) => <Chip key={a.name} on={a.name === d.area} onClick={() => put({ area: a.name })}>{a.name} · <span className="tnum">{formatTzs(a.fee)}</span></Chip>)}</div></fieldset>
        <Label text={t("dl_address")}><input value={d.address} onChange={(e) => put({ address: e.target.value })} maxLength={200} placeholder={t("dl_address_hint")} autoComplete="off" className={INPUT} /></Label>
        <PlaceField at={d.place} set={(place) => put({ place })} mapsKey={mapsKey} />
        <fieldset><legend className="mb-1.5 text-sm font-medium">{t("dl_promise")}</legend><div className="flex flex-wrap gap-2">{MINUTES.map((m) => <Chip key={m} on={m === d.minutes} onClick={() => put({ minutes: m })}>{t("dl_min", m)}</Chip>)}</div></fieldset>
        <Label text={t("dl_note")}><input value={d.note} onChange={(e) => put({ note: e.target.value })} maxLength={300} autoComplete="off" className={INPUT} /></Label>
        {!good && <p className="text-sm text-signal">{t("dl_need")}</p>}
        <Button type="submit" variant="primary" className={BIG} disabled={!good}>{t("dl_to_menu")}</Button>
      </form>
    </div>
  );
}
