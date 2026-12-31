"use client";
// The rider's own phone. The link they were sent is their key: it is taken out of the address at once and kept on this phone only.
import "./white.css";
import "./delivery.css";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { formatTzs } from "@/lib/money";
import { onMap, wayTo } from "@/lib/place";
import type { Delivery } from "@/lib/types";
import { DishPic } from "./dish";
import { Ask, setLang, useAge, useLang, useT } from "./pos/kit";
import { Button, cx, Loading } from "./ui";

interface Stop extends Omit<Delivery, "riderId" | "riderName"> { id: string; number: number; customerName?: string; note?: string; items: { name: string; qty: number }[]; collect: number }
interface Round { business: { name: string; phone?: string }; rider: { name: string }; orders: Stop[] }
type Gps = "off" | "wait" | "on" | "denied" | "none" | "weak";
const KEY = "delve_rider", ON = "delve_rider_sharing", EVERY = 10_000;
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, put = (k: string, v: string | null) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* this visit only */ } };
let held: string | null | undefined;
/** The key from the address wins over the one kept before. */
function key(): string | null {
  if (held !== undefined) return held;
  const h = decodeURIComponent(location.hash.slice(1));
  if (/^[A-Za-z0-9]+\.[\w-]+$/.test(h)) { put(KEY, h); history.replaceState(null, "", location.pathname); return (held = h); }
  return (held = get(KEY));
}
const call = async (method: string, path = "", body?: unknown) => {
  try {
    const r = await fetch(`/api/v1/rider${path}`, { method, cache: "no-store", signal: AbortSignal.timeout(15_000), headers: { "x-delve-rider": key() ?? "", ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json().catch(() => null) };
  } catch { return { status: 0, data: null }; }
};
const nothing = () => () => {};

export function RiderPage() {
  const has = useSyncExternalStore(nothing, () => !!key(), () => null);
  return <div className="white min-h-dvh">{has === null ? <Loading /> : has ? <MyRound /> : <Stopped title="rd_title" text="rd_no_link" />}</div>;
}
const Stopped = ({ title, text }: { title: string; text: string }) => { const t = useT(); return <main className="mx-auto grid min-h-dvh max-w-sm content-center justify-items-center gap-3 p-6 text-center"><Image unoptimized src="/delve-mark.png" alt="DELVE" width={72} height={54} /><h1 className="text-xl font-semibold">{t(title)}</h1><p className="text-signal">{t(text)}</p></main>; };

function MyRound() {
  const t = useT(), lang = useLang(), age = useAge(), [round, setRound] = useState<Round | null>(null), [down, setDown] = useState(false), [bad, setBad] = useState(false), [now, setNow] = useState(() => Date.now()), [ask, setAsk] = useState<Stop | null>(null), [busy, setBusy] = useState(false);
  const take = useCallback((r: { status: number; data: unknown }) => { if (r.status === 200) { setRound(r.data as Round); setDown(false); } else if (r.status === 401) setBad(true); else setDown(true); }, []);
  const gps = useGps(take);
  useEffect(() => {
    let off = false;
    const ask = async () => { setNow(Date.now()); if (document.hidden) return; const r = await call("GET"); if (!off) take(r); };
    void ask(); const id = setInterval(ask, 15_000); document.addEventListener("visibilitychange", ask); addEventListener("online", ask);
    return () => { off = true; clearInterval(id); document.removeEventListener("visibilitychange", ask); removeEventListener("online", ask); };
  }, [take]);
  if (bad) return <Stopped title="rd_bad" text="rd_bad_text" />;
  if (!round) return down ? <Stopped title="rd_title" text="rd_offline" /> : <Loading />;
  const done = async (o: Stop) => { setBusy(true); take(await call("POST", `/orders/${o.id}/done`)); setBusy(false); }, on = gps.state === "on" || gps.state === "wait";
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4 pb-10">
      <header className="flex items-center justify-between gap-3"><div><p className="text-sm text-signal">{round.business.name}</p><h1 className="text-2xl font-semibold">{t("rd_hello", round.rider.name)}</h1></div>
        <div className="flex">{(["en", "sw"] as const).map((l) => <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setLang(l)} className={cx("min-h-11 px-2 text-sm font-medium", l === lang ? "text-teal-hi underline underline-offset-4" : "text-signal")}>{l === "en" ? "English" : "Kiswahili"}</button>)}</div></header>
      {down && <p role="alert" className="rounded-xl border border-warn bg-warn/10 px-4 py-3 font-medium text-warn">{t("rd_offline")}</p>}
      <section className={cx("rounded-2xl border p-4", gps.state === "on" ? "border-teal bg-teal/10" : "border-line")}>
        <p role="status" className="flex items-center gap-2.5 font-semibold"><span className={cx("size-3 shrink-0 rounded-full", gps.state === "on" ? "bg-teal" : on ? "bg-warn" : "bg-signal")} />{t(gps.state === "on" ? "rd_share_on" : gps.state === "wait" ? "rd_share_wait" : "rd_share_off")}</p>
        {gps.sent > 0 && on && <p className="text-sm text-signal">{t("rd_sent", now - gps.sent < 60_000 ? t("dl_seen_now") : t("dl_seen", age(now - gps.sent)))}</p>}
        {(gps.state === "denied" || gps.state === "none" || gps.state === "weak") && <p role="alert" className="mt-1 text-warn">{t(gps.state === "denied" ? "rd_share_denied" : gps.state === "none" ? "rd_share_none" : "rd_share_weak")}</p>}
        <p className="mt-1 mb-3 text-sm text-signal">{t("rd_share_why")}</p>
        {gps.state !== "none" && <Button variant={on ? "secondary" : "primary"} className={cx("min-h-14 w-full text-base", !on && "fp-metal")} onClick={on ? gps.stop : gps.start}>{t(on ? "rd_share_stop" : "rd_share_start")}</Button>}
      </section>
      <h2 className="pt-1 text-lg font-semibold">{t("rd_title")} <span className="tnum font-normal text-signal">{round.orders.length || ""}</span></h2>
      {!round.orders.length && <p className="rounded-2xl border border-line p-6 text-center text-signal">{t("rd_none")}</p>}
      <ul className="space-y-4">{round.orders.map((o) => {
        const at = o.lat === undefined ? null : { lat: o.lat, lng: o.lng! }, left = o.dueAt && Math.round((o.dueAt - now) / 60_000), btn = "inline-flex min-h-14 items-center justify-center rounded-xl px-4 text-center font-semibold";
        return (
          <li key={o.id} className="dl-card overflow-hidden rounded-3xl border border-line">
            <div className="dl-dishes">{o.items.slice(0, 3).map((i, n) => <DishPic key={n} productId="" name={i.name} />)}</div>
            <div className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="text-xl font-semibold break-words">{o.customerName}</h3><p className="text-sm text-signal">{t("order_short", o.number)}</p></div>
                {typeof left === "number" && <span className={cx("tnum shrink-0 rounded-full px-3 py-1 text-sm font-semibold", left < 0 ? "bg-crit/10 text-crit" : left <= 10 ? "bg-warn/10 text-warn" : "bg-teal/10 text-teal-hi")}>{t(left < 0 ? "dl_late" : "dl_left", Math.abs(left))}</span>}</div>
              <p className="text-lg">{o.area}{o.address && <span className="block text-base">{o.address}</span>}</p>
              <p className="text-signal">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
              <p className={cx("rounded-xl px-3.5 py-2.5 text-lg font-semibold", o.collect ? "bg-warn/10 text-warn" : "bg-teal/10 text-teal-hi")}>{o.collect ? t("rd_collect", formatTzs(o.collect)) : t("rd_paid")}</p>
              <div className="grid grid-cols-2 gap-2"><a href={wayTo(at, [o.address, o.area, "Tanzania"].filter(Boolean).join(", "))} target="_blank" rel="noopener" className={cx(btn, "border border-line")}>{t("rd_way")}</a><a href={`tel:${o.phone.replace(/[^\d+]/g, "")}`} className={cx(btn, "border border-line")}>{t("rd_call")}</a></div>
              {at && <a href={onMap(at)} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-teal-hi underline underline-offset-4">{t("dl_place_see")}</a>}
              <Button variant="primary" busy={busy} className="fp-metal min-h-14 w-full text-base" onClick={() => setAsk(o)}>{t("rd_done")}</Button>
            </div>
          </li>
        );
      })}</ul>
      {ask && <Ask title={t("rd_done_sure", ask.customerName ?? "")} text={ask.collect ? t("rd_collect", formatTzs(ask.collect)) : t("rd_paid")} action={t("rd_yes")} onYes={() => void done(ask)} onClose={() => setAsk(null)} />}
    </main>
  );
}

/** Reads the phone's GPS and sends the newest place at most every ten seconds. Only after the rider asked for it. */
function useGps(refused: (r: { status: number; data: unknown }) => void) {
  const [state, setState] = useState<Gps>("off"), [sent, setSent] = useState(0), stopping = useRef<(() => void) | null>(null);
  const start = useCallback(() => {
    if (stopping.current) return;
    if (!navigator.geolocation || !isSecureContext) return setState("none");
    setState("wait"); put(ON, "1");
    let last = 0, sending = false, newest: GeolocationPosition | null = null, lock: WakeLockSentinel | null = null, over = false;
    const send = async () => {
      if (!newest || sending || Date.now() - last < EVERY) return;
      const c = newest.coords; sending = true; newest = null; last = Date.now();
      const r = await call("PUT", "/place", { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy }); sending = false;
      if (over) { if (r.status === 200) void call("DELETE", "/place"); return; }
      if (r.status === 200) { setState("on"); setSent(Date.now()); } else if (r.status === 401) refused(r); else setState("wait");
    };
    const awake = () => { if (document.visibilityState === "visible" && !over) navigator.wakeLock?.request("screen").then((l) => { if (over) void l.release(); else lock = l; }).catch(() => { /* battery saver */ }); };
    const watch = navigator.geolocation.watchPosition((p) => { newest = p; void send(); }, (e) => { if (e.code === e.PERMISSION_DENIED) { stop(); setState("denied"); } else setState("weak"); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30_000 });
    const beat = setInterval(() => void send(), 2000);
    const stop = () => { over = true; navigator.geolocation.clearWatch(watch); clearInterval(beat); document.removeEventListener("visibilitychange", awake); void lock?.release(); stopping.current = null; };
    awake(); document.addEventListener("visibilitychange", awake); stopping.current = stop;
  }, [refused]);
  const stop = useCallback(() => { stopping.current?.(); put(ON, null); setState("off"); setSent(0); void call("DELETE", "/place"); }, []);
  // Sharing was on when the page was last open, and the phone already allows it: carry on without another tap.
  useEffect(() => { const id = get(ON) ? setTimeout(start, 0) : undefined; return () => { clearTimeout(id); stopping.current?.(); }; }, [start]);
  return { state, sent, start, stop };
}
