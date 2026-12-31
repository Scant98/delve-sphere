"use client";
import qrcode from "qrcode-generator";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { api, errMsg } from "@/lib/client";
import type { Business, GuestLinks } from "@/lib/types";
import { useStore } from "./store";
import { useApi } from "./use-api";
import { Button, Card, Confirm, Loading, Notice, Toggle } from "./ui";

/** Dark squares on white, whatever the theme: a camera needs that. */
export function QrCode({ text, className }: { text: string; className?: string }) {
  const { d, n } = useMemo(() => { const q = qrcode(0, "M"); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ""; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`; return { d, n: n + 8 }; }, [text]);
  return <svg viewBox={`0 0 ${n} ${n}`} className={className} shapeRendering="crispEdges" role="img" aria-label="QR code"><path d={`M0 0h${n}v${n}H0z`} fill="#fff" /><path d={d} fill="#000" /></svg>;
}

/** Guest pages: on or off, ordering ahead, and the codes to print. */
export function ConnectSettings({ now }: { now: Business["connect"] }) {
  const s = useStore(), owner = s.me?.role === "owner", { data, reload } = useApi<GuestLinks>(now ? "/connect/links" : null), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ tone: "teal" | "crit"; text: string } | null>(null), [ask, setAsk] = useState<"renew" | "off" | null>(null);
  async function go(body: object | null, done: string) { setAsk(null); setBusy(true); setMsg(null); try { await api("/connect", body ? { method: "PUT", body } : { method: "DELETE" }); reload(); setMsg({ tone: "teal", text: done }); } catch (e) { setMsg({ tone: "crit", text: errMsg(e) }); } setBusy(false); }
  const copy = (x: string) => void navigator.clipboard?.writeText(x).then(() => setMsg({ tone: "teal", text: "Link copied." })).catch(() => setMsg({ tone: "crit", text: "The link could not be copied." }));
  return (
    <Card>
      <div className="flex items-start justify-between gap-4"><h2 id="connect" className="scroll-mt-24 text-lg font-semibold">Guest pages</h2>{owner && <Toggle checked={!!now} disabled={busy} label="Let guests write and order from their phone" onChange={(v) => (v ? void go({}, "Guest pages are on. Next, print the table codes.") : setAsk("off"))} />}</div>
      <p className="mb-5 max-w-prose text-sm text-signal">Guests scan the code on their table to see the menu, ask a question, ask for the bill or send an order. Nothing reaches the kitchen until a waiter or cashier accepts it. Guests see a bill only after staff show it to them.</p>
      {now && (!data ? <Loading /> : <div className="grid gap-6">
        <section><h3 className="mb-2 font-medium">Table codes</h3>
          {data.tables.length ? <><p className="mb-3 text-sm text-signal">{data.tables.length} {data.tables.length === 1 ? "table" : "tables"}. The codes stay the same when you print them again.</p><Button onClick={() => window.print()}>Print the codes</Button><PrintCodes tables={data.tables} name={s.business!.name} /></> : <p className="text-sm text-signal">Add tables first.</p>}</section>
        <section><div className="flex items-start justify-between gap-4"><h3 className="font-medium">Order ahead</h3>{owner && <Toggle checked={now.shop} disabled={busy} label="Take orders for pickup" onChange={(v) => void go({ shop: v }, v ? "Guests can now order for pickup." : "Ordering ahead is off.")} />}</div>
          <p className="mb-3 max-w-prose text-sm text-signal">One link for everyone who wants to order for pickup. Put it on WhatsApp, Instagram or a poster. Guests leave a name and a phone number.</p>
          {data.shop && <div className="flex flex-wrap items-center gap-4"><QrCode text={location.origin + data.shop} className="size-36 rounded-xl" /><Button onClick={() => copy(location.origin + data.shop)}>Copy the link</Button></div>}</section>
        {owner && <section><h3 className="mb-1 font-medium">New codes</h3><p className="mb-3 text-sm text-signal">Use this if a code is misused. Every printed code and every link stops working.</p><Button onClick={() => setAsk("renew")} disabled={busy}>Make new codes</Button></section>}
      </div>)}
      {msg && <div className="mt-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      {ask && <Confirm title={ask === "off" ? "Turn guest pages off?" : "Make new codes?"} message={ask === "off" ? "The printed codes stop working. If you turn this on again, you must print new ones." : "The codes on the tables stop working until you print and replace them."} action={ask === "off" ? "Turn off" : "Make new codes"} onConfirm={() => void (ask === "off" ? go(null, "Guest pages are off.") : go({ renew: true }, "New codes are ready to print."))} onClose={() => setAsk(null)} />}
    </Card>
  );
}
/** Six cards to a page. On screen it stays hidden. */
const PrintCodes = ({ tables, name }: { tables: GuestLinks["tables"]; name: string }) => createPortal(
  <div className="code-sheet">{tables.map((t) => <div key={t.id} className="code-card"><p className="code-name">{name}</p><QrCode text={location.origin + t.path} className="code-qr" /><p className="code-table">{t.name}</p><p>Scan to order, ask or get the bill</p><p>Scan kuagiza, kuuliza au kuomba bili</p></div>)}</div>, document.body);
