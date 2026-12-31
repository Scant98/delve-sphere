"use client";
import { useState, type FormEvent } from "react";
import { PAYMENT_METHODS, type Business, type PaymentMethod } from "@/lib/types";
import { METHOD_LABEL } from "@/lib/money";
import { api, asList, errMsg, fmtDateTime } from "@/lib/client";
import { useStore } from "./store";
import { useApi } from "./use-api";
import { ThemePicker } from "./theme";
import { Badge, Button, Card, Confirm, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Textarea, Toggle } from "./ui";

export function SettingsView() {
  const s = useStore();
  if (!s.business) return <Loading />;
  return (
    <>
      <PageHeader title="Settings" sub={`Business code ${s.business.code}`} />
      <div className="space-y-6">
        <Card>
          <h2 className="text-lg font-semibold">Appearance</h2>
          <p className="mb-4 text-sm text-signal">Theme for this device only. Receipts always print black on white.</p>
          <ThemePicker />
        </Card>
        <BusinessForm key={s.business.id} b={s.business} />
        {s.business.vertical === "restaurant" && <KitchenScreen on={s.business.kitchenScreen !== false} owner={s.me?.role === "owner"} />}
        <PaymentChannels enabled={s.business.paymentMethods ?? [...PAYMENT_METHODS]} />
        <Webhooks />
      </div>
    </>
  );
}

function BusinessForm({ b }: { b: Business }) {
  const [f, setF] = useState({ name: b.name, tin: b.tin ?? "", vrn: b.vrn ?? "", address: b.address ?? "", phone: b.phone ?? "", receiptFooter: b.receiptFooter ?? "", vat: String(b.vatRatePercent) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: "teal" | "crit"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const er: Record<string, string> = {};
    if (!f.name.trim()) er.name = "Business name is required";
    const vat = Number(f.vat);
    if (f.vat === "" || !Number.isInteger(vat) || vat < 0 || vat > 30) er.vat = "VAT must be a whole number from 0 to 30";
    setErrors(er); setMsg(null);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await api("/business", { method: "PATCH", body: { name: f.name.trim(), tin: f.tin.trim(), vrn: f.vrn.trim(), address: f.address.trim(), phone: f.phone.trim(), receiptFooter: f.receiptFooter.trim(), vatRatePercent: vat } });
      setMsg({ tone: "teal", text: "Saved." });
    } catch (err) { setMsg({ tone: "crit", text: errMsg(err) }); }
    setBusy(false);
  }

  return (
    <Card>
      <h2 className="mb-4 text-lg font-semibold">Business profile</h2>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><Field label="Business name" error={errors.name}>{(id, d) => <Input id={id} aria-describedby={d} value={f.name} onChange={set("name")} maxLength={80} />}</Field></div>
        <Field label="TIN">{(id) => <Input id={id} value={f.tin} onChange={set("tin")} maxLength={30} />}</Field>
        <Field label="VRN">{(id) => <Input id={id} value={f.vrn} onChange={set("vrn")} maxLength={30} />}</Field>
        <Field label="Address">{(id) => <Input id={id} value={f.address} onChange={set("address")} maxLength={120} />}</Field>
        <Field label="Phone">{(id) => <Input id={id} type="tel" value={f.phone} onChange={set("phone")} maxLength={30} />}</Field>
        <Field label="VAT rate (%)" error={errors.vat} hint="Prices are VAT-inclusive. 18% is the Tanzania standard rate.">{(id, d) => <Input id={id} aria-describedby={d} inputMode="numeric" value={f.vat} onChange={(e) => setF((p) => ({ ...p, vat: e.target.value.replace(/\D/g, "") }))} maxLength={2} />}</Field>
        <div className="sm:col-span-2"><Field label="Receipt footer">{(id) => <Textarea id={id} rows={2} value={f.receiptFooter} onChange={set("receiptFooter")} maxLength={200} />}</Field></div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <Button type="submit" variant="primary" busy={busy}>Save changes</Button>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        </div>
      </form>
    </Card>
  );
}

/** Owner only. Off: no kitchen screen; the kitchen rings a bell and the waiter marks the food served. */
function KitchenScreen({ on, owner }: { on: boolean; owner: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function toggle(screen: boolean) {
    setBusy(true); setErr(null);
    try { await api("/business", { method: "PATCH", body: { kitchenScreen: screen } }); }
    catch (e) { setErr(errMsg(e)); }
    setBusy(false);
  }
  return (
    <Card>
      <h2 className="text-lg font-semibold">Kitchen screen</h2>
      <p className="mb-4 text-sm text-signal">{on ? "The kitchen has its own screen to start and finish food." : "Kitchen bell only: there is no kitchen screen. The kitchen rings the bell when food is ready, and the waiter marks it served."}</p>
      {err && <div className="mb-3"><Notice tone="crit">{err}</Notice></div>}
      <div className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
        <span className="text-sm font-medium">{on ? "Kitchen screen on" : "Kitchen bell only"}</span>
        <Toggle checked={!on} disabled={busy || !owner} onChange={(bell) => toggle(!bell)} label="Kitchen bell only" />
      </div>
      {!owner && <p className="mt-2 text-xs text-signal">Only the owner can change this.</p>}
    </Card>
  );
}

/** Which payment methods the counter may take. Saves on toggle; the store updates from the change stream. */
function PaymentChannels({ enabled }: { enabled: PaymentMethod[] }) {
  const [busy, setBusy] = useState<PaymentMethod | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function toggle(m: PaymentMethod, on: boolean) {
    setBusy(m); setErr(null);
    try { await api("/business", { method: "PATCH", body: { paymentMethods: PAYMENT_METHODS.filter((x) => (x === m ? on : enabled.includes(x))) } }); }
    catch (e) { setErr(errMsg(e)); }
    setBusy(null);
  }
  return (
    <Card>
      <h2 className="text-lg font-semibold">Payment channels</h2>
      <p className="mb-4 text-sm text-signal">Choose the ways customers can pay. Only these are offered at the counter; past payments keep their method.</p>
      {err && <div className="mb-3"><Notice tone="crit">{err}</Notice></div>}
      <ul className="grid gap-2 sm:grid-cols-2">
        {PAYMENT_METHODS.map((m) => {
          const on = enabled.includes(m), last = on && enabled.length === 1;
          return (
            <li key={m} className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{METHOD_LABEL[m]}</span><span className="block text-xs text-signal">{last ? "At least one channel must stay on" : on ? "Offered at the counter" : "Off"}</span></span>
              <Toggle checked={on} disabled={busy !== null || last} onChange={(v) => toggle(m, v)} label={METHOD_LABEL[m]} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

interface Hook { id: string; url: string; events: string[]; active: boolean }

function Webhooks() {
  const { data, error, reload } = useApi<unknown>("/webhooks");
  const hooks = data ? asList<Hook>(data, "webhooks") : undefined;
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<{ url: string; secret: string } | null>(null);
  const [del, setDel] = useState<Hook | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [delErr, setDelErr] = useState<string | null>(null);
  const [log, setLog] = useState<Hook | null>(null);

  async function remove() {
    if (!del) return;
    setDelBusy(true); setDelErr(null);
    try { await api(`/webhooks/${del.id}`, { method: "DELETE" }); setDel(null); reload(); } catch (e) { setDelErr(errMsg(e)); }
    setDelBusy(false);
  }

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="text-lg font-semibold">Webhooks</h2><p className="text-sm text-signal">Signed HTTPS callbacks for order events.</p></div>
        <Button variant="primary" onClick={() => setAdding(true)}>Add webhook</Button>
      </div>
      {error && !hooks ? <ErrorState message={error} onRetry={reload} /> : !hooks ? <Loading /> : hooks.length === 0 ? <Empty>No webhooks yet.</Empty> : (
        <ul className="space-y-2">
          {hooks.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{h.url}</p>
                <p className="text-xs text-signal">{h.events.join(", ")}</p>
              </div>
              <div className="flex items-center gap-1">
                {!h.active && <Badge tone="warn">Inactive</Badge>}
                <Button small variant="ghost" onClick={() => setLog(h)}>Deliveries</Button>
                <Button small variant="ghost" onClick={() => setDel(h)}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {adding && <WebhookForm onClose={() => setAdding(false)} onCreated={(h) => { setAdding(false); setSecret(h); reload(); }} />}
      {secret && <SecretDialog {...secret} onClose={() => setSecret(null)} />}
      {del && <Confirm title="Delete webhook" message={`Stop sending events to ${del.url}?`} action="Delete" busy={delBusy} error={delErr} onConfirm={remove} onClose={() => { setDel(null); setDelErr(null); }} />}
      {log && <Deliveries hook={log} onClose={() => setLog(null)} />}
    </Card>
  );
}

function WebhookForm({ onClose, onCreated }: { onClose: () => void; onCreated: (h: { url: string; secret: string }) => void }) {
  const [url, setUrl] = useState("https://");
  const [events, setEvents] = useState("*");
  const [error, setError] = useState<string>();
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try { new URL(url); } catch { return setError("Enter a full URL, e.g. https://example.com/hook"); }
    setError(undefined); setBusy(true); setFormErr(null);
    const list = events.split(",").map((x) => x.trim()).filter(Boolean);
    try {
      const r = await api<{ url: string; secret: string }>("/webhooks", { method: "POST", body: { url: url.trim(), events: list.length ? list : ["*"] } });
      onCreated({ url: r.url, secret: r.secret });
    } catch (err) { setFormErr(errMsg(err)); setBusy(false); }
  }
  return (
    <Modal title="New webhook" onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        {formErr && <Notice tone="crit">{formErr}</Notice>}
        <Field label="Endpoint URL" error={error}>{(id, d) => <Input id={id} aria-describedby={d} type="url" value={url} onChange={(e) => setUrl(e.target.value)} autoFocus spellCheck={false} />}</Field>
        <Field label="Events" hint="Comma-separated: *, order.upserted, order.upserted:paid">{(id, d) => <Input id={id} aria-describedby={d} value={events} onChange={(e) => setEvents(e.target.value)} spellCheck={false} />}</Field>
        <div className="flex gap-2"><Button type="submit" variant="primary" busy={busy}>Create</Button><Button onClick={onClose}>Cancel</Button></div>
      </form>
    </Modal>
  );
}

function SecretDialog({ url, secret, onClose }: { url: string; secret: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(secret); setCopied(true); } catch { setCopied(false); }
  }
  return (
    <Modal title="Webhook secret" onClose={onClose} sticky>
      <div className="space-y-4">
        <Notice tone="warn">Copy this secret now. It is shown only once and cannot be retrieved later.</Notice>
        <p className="truncate text-sm text-signal">{url}</p>
        <input readOnly aria-label="Webhook secret" value={secret} onFocus={(e) => e.currentTarget.select()} className="w-full min-h-11 rounded-xl border border-line bg-abyss px-3 font-mono text-sm text-teal-hi" />
        <div className="flex items-center gap-2">
          <Button variant="primary" onClick={copy}>{copied ? "Copied" : "Copy secret"}</Button>
          <Button onClick={onClose}>I have saved it</Button>
        </div>
      </div>
    </Modal>
  );
}

interface Delivery { id: string | number; status?: string; attempts?: number; type?: string; action?: string; eventSeq?: number; lastError?: string | null; lastStatus?: number; createdAt?: number; deliveredAt?: number; nextAttemptAt?: number | null }

function Deliveries({ hook, onClose }: { hook: Hook; onClose: () => void }) {
  const { data, error, reload } = useApi<unknown>(`/webhooks/${hook.id}/deliveries`);
  const rows = data ? asList<Delivery>(data, "deliveries") : undefined;
  return (
    <Modal title="Recent deliveries" onClose={onClose} wide>
      <p className="mb-3 truncate text-sm text-signal">{hook.url}</p>
      {error && !rows ? <ErrorState message={error} onRetry={reload} /> : !rows ? <Loading /> : rows.length === 0 ? <Empty>No deliveries yet.</Empty> : (
        <ul className="divide-y divide-line text-sm">
          {rows.map((d) => {
            const st = String(d.status ?? "");
            const ok = st === "delivered" || st === "ok" || st === "success";
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="min-w-0">
                  <span className="font-medium">{String(d.type ?? "event")}{d.action ? `:${d.action}` : ""}</span>
                  <span className="ml-2 text-xs text-signal">{d.createdAt ? fmtDateTime(d.createdAt) : ""}{d.attempts != null ? ` · ${d.attempts} ${d.attempts === 1 ? "attempt" : "attempts"}` : ""}{d.lastStatus ? ` · HTTP ${d.lastStatus}` : ""}</span>
                  {d.lastError && <span className="block truncate text-xs text-crit">{d.lastError}</span>}
                </span>
                <Badge tone={ok ? "teal" : st === "failed" ? "crit" : "warn"}>{st || "pending"}</Badge>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
