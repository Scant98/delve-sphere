"use client";
import { useState, type FormEvent } from "react";
import { api, errMsg } from "@/lib/client";
import type { StoreSettings } from "@/lib/store";
import { Button, Card, Field, Input, Notice, PageHeader, Textarea } from "../ui";
import { useAdmin, Waiting } from "./console";

interface Data { settings: StoreSettings; online: "off" | "test" | "live"; email: { missing: string[]; sent: number; waiting: number; failed: number; lastError: string } }
export function Settings() {
  const { data, error, reload } = useAdmin<Data>("/admin/store/settings");
  return data ? <Form data={data} /> : <Waiting error={error} reload={reload} />;
}
function Form({ data }: { data: Data }) {
  const s = data.settings, [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ tone: "crit" | "teal"; text: string }>();
  const [alertEmail, setAlertEmail] = useState(s.alertEmail), [testing, setTesting] = useState(false), [test, setTest] = useState<{ tone: "crit" | "teal"; text: string }>(), mail = data.email;
  async function sendTest() {
    setTesting(true); setTest(undefined);
    try { await api("/admin/store/email", { method: "POST", body: { to: alertEmail.trim() } }); setTest({ tone: "teal", text: `Sent to ${alertEmail.trim()}. Check the spam folder if you do not see it.` }); }
    catch (x) { setTest({ tone: "crit", text: errMsg(x) }); } finally { setTesting(false); }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries([...new FormData(e.currentTarget)].map(([k, v]) => [k, String(v)])) as Record<string, string>;
    setBusy(true); setMsg(undefined);
    try { await api("/admin/store/settings", { method: "PUT", body: { ...f, deliveryFee: f.deliveryFee.trim() === "" ? null : Number(f.deliveryFee.replace(/\D/g, "")), vatPercent: Number(f.vatPercent || 0) } }); setMsg({ tone: "teal", text: "Saved." }); }
    catch (x) { setMsg({ tone: "crit", text: errMsg(x) }); } finally { setBusy(false); }
  }
  return (
    <>
      <PageHeader title="Settings" sub="What customers see on invoices and at checkout." />
      <form onSubmit={save} className="grid max-w-3xl gap-4">
        <Card className="space-y-4"><h2 className="font-semibold">How customers pay</h2>
          <Notice tone={data.online === "live" ? "teal" : "warn"}>{data.online === "live" ? "Online payment is on (Pesapal)." : data.online === "test" ? "Online payment is in test mode. Test cards mark orders as paid, and no real money moves." : "Online payment is off. Add your Pesapal keys on the server to switch it on. Bank, mobile money and cash work now."}</Notice>
          <Field label="Bank and mobile money details" hint="Shown on every unpaid invoice. Write one account per line, with the account name.">{(id, d) => <Textarea id={id} aria-describedby={d} name="payInstructions" rows={5} maxLength={1500} defaultValue={s.payInstructions} />}</Field></Card>
        <Card className="space-y-4"><h2 className="font-semibold">Email</h2>
          <Notice tone={mail.missing.length || mail.lastError ? "warn" : "teal"}>{mail.missing.length ? `Email is off. Still missing on the server: ${mail.missing.join(", ")}. Customers can order and track without it.` : `Email is on. Last 7 days: ${mail.sent} sent, ${mail.waiting} waiting, ${mail.failed} failed.${mail.lastError ? ` Last problem: ${mail.lastError}` : ""}`}</Notice>
          <Field label="Send order alerts to" hint="You get an email for each new order and each payment to check. Leave empty for no alerts.">{(id, d) => <Input id={id} aria-describedby={d} name="alertEmail" type="email" maxLength={200} value={alertEmail} onChange={(e) => setAlertEmail(e.target.value)} />}</Field>
          {!mail.missing.length && <Button small busy={testing} disabled={!alertEmail.trim()} onClick={sendTest}>Send a test email</Button>}
          {test && <Notice tone={test.tone}>{test.text}</Notice>}</Card>
        <Card className="space-y-4"><h2 className="font-semibold">Delivery</h2>
          <Field label="Delivery price (TZS)" hint="One price for every delivery, 0 for free. Leave empty to set it on each order.">{(id, d) => <Input id={id} aria-describedby={d} name="deliveryFee" inputMode="numeric" defaultValue={s.deliveryFee ?? ""} />}</Field>
          <Field label="Where customers collect">{(id) => <Input id={id} name="pickupAddress" maxLength={300} defaultValue={s.pickupAddress} />}</Field></Card>
        <Card className="space-y-4"><h2 className="font-semibold">On the invoice</h2>
          <Field label="Seller name">{(id) => <Input id={id} name="sellerName" required maxLength={120} defaultValue={s.sellerName} />}</Field>
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Address">{(id) => <Input id={id} name="sellerAddress" maxLength={300} defaultValue={s.sellerAddress} />}</Field><Field label="TIN">{(id) => <Input id={id} name="tin" maxLength={30} defaultValue={s.tin} />}</Field>
            <Field label="VAT included in prices (%)" hint="0 leaves the VAT line off.">{(id, d) => <Input id={id} aria-describedby={d} name="vatPercent" type="number" min={0} max={50} step="0.5" defaultValue={s.vatPercent} />}</Field><Field label="WhatsApp number" hint="With the country code.">{(id, d) => <Input id={id} aria-describedby={d} name="whatsapp" defaultValue={s.whatsapp} />}</Field></div></Card>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <div><Button type="submit" variant="primary" busy={busy}>Save settings</Button></div>
      </form>
    </>
  );
}
