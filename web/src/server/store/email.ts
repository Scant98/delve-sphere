// Shop emails, sent through Resend's HTTP API (resend.com/docs). They are queued in store.db in the same transaction as
// the order change, then sent by a small worker: a mail problem never blocks an order, and a restart loses nothing.
import { randomUUID } from "node:crypto";
import { PAY_METHODS, statusLabel, tzs, type Order, type OrderPayment } from "../../lib/store.ts";
import { settings } from "./catalog.ts";
import { all, get, run } from "./db.ts";

const DAY = 24 * 3600_000;
/** Resend forgets idempotency keys after 24 hours, so every retry stays inside that window. */
const RETRY = [5_000, 60_000, 5 * 60_000, 30 * 60_000, 2 * 3600_000, 6 * 3600_000, 12 * 3600_000];

const config = () => ({ key: process.env.RESEND_API_KEY, from: process.env.EMAIL_FROM, site: process.env.PUBLIC_SERVER_URL?.replace(/\/$/, "") });
const missing = () => { const c = config(); return [!c.key && "RESEND_API_KEY", !c.from && "EMAIL_FROM", !c.site && "PUBLIC_SERVER_URL"].filter((x): x is string => !!x); };
export const emailReady = () => missing().length === 0;
export function emailStatus() {
  const n = (status: string) => get<{ n: number }>("SELECT COUNT(*) n FROM emails WHERE status=? AND createdAt>?", status, Date.now() - 7 * DAY)!.n;
  return { missing: missing(), sent: n("sent"), waiting: n("waiting"), failed: n("failed"),
    lastError: get<{ error: string }>("SELECT error FROM emails WHERE status IN ('waiting','failed') AND error<>'' ORDER BY seq DESC LIMIT 1")?.error ?? "" };
}

// ---------- writing ----------
interface Message { subject: string; lines: string[]; items?: [string, string][]; button?: { label: string; path: string }; foot?: string }
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function render(m: Message) {
  const { site } = config(), s = settings(), url = m.button && site + m.button.path;
  const foot = [m.foot, `${s.sellerName}${s.whatsapp ? `, WhatsApp +${s.whatsapp.replace(/\D/g, "")}` : ""}`].filter((x): x is string => !!x);
  const text = [...m.lines, m.items?.map(([a, b]) => `${a}: ${b}`).join("\n"), url && `${m.button!.label}: ${url}`, ...foot].filter(Boolean).join("\n\n");
  const p = (l: string, style = "") => `<p style="margin:0 0 16px;${style}">${esc(l).replace(/\n/g, "<br>")}</p>`;
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f4f5f6;font:16px/24px Arial,sans-serif;color:#212427"><div style="max-width:560px;margin:0 auto;padding:32px;background:#fff;border-radius:8px">`
    + `<p style="margin:0 0 24px;font-weight:bold;letter-spacing:2px">DELVE</p><h1 style="margin:0 0 16px;font-size:22px;line-height:28px">${esc(m.subject)}</h1>${m.lines.map((l) => p(l)).join("")}`
    + (m.items ? `<table style="width:100%;margin:0 0 24px;border-collapse:collapse">${m.items.map(([a, b]) => `<tr><td style="padding:8px 0;border-bottom:1px solid #eef0f1">${esc(a)}</td><td style="padding:8px 0;border-bottom:1px solid #eef0f1;text-align:right">${esc(b)}</td></tr>`).join("")}</table>` : "")
    + (url ? `<p style="margin:0 0 24px"><a href="${esc(url)}" style="display:inline-block;padding:10px 20px;border-radius:4px;background:#25d366;color:#06281a;font-weight:bold;text-decoration:none">${esc(m.button!.label)}</a></p>` : "")
    + `${foot.map((l) => p(l, "font-size:13px;line-height:19px;color:#50565e")).join("")}</div></body></html>`;
  return { text, html };
}
/** Does nothing until email is set up, so switching it on later does not send old news. */
function queue(to: string, m: Message, expiresAt = Date.now() + DAY) {
  if (!to || !emailReady()) return;
  const { text, html } = render(m), now = Date.now();
  run("INSERT INTO emails(id,recipient,subject,text,html,status,tries,nextAt,expiresAt,createdAt) VALUES(?,?,?,?,?,'waiting',0,?,?,?)", randomUUID(), to, m.subject.replace(/\s+/g, " "), text, html, now, expiresAt, now);
  startEmail();
}

const table = (o: Order): [string, string][] => [
  ...o.items.map((i): [string, string] => [`${i.qty} × ${i.brand} ${i.model}`, i.unitPrice === null ? "To be confirmed" : tzs(i.unitPrice * i.qty)]),
  ["Delivery", o.fulfilment === "pickup" ? "You collect" : o.deliveryFee === null ? "To be confirmed" : o.deliveryFee ? tzs(o.deliveryFee) : "Free"],
  ["Total", o.total === null ? "To be confirmed" : tzs(o.total)],
];
const link = (o: Order, label: string) => ({ label, path: `/hardware/orders/${o.invoice}` });
const hello = (o: Order) => `Hello ${o.name},`;

export function mailPlaced(o: Order) {
  const pay = o.status === "awaiting_payment";
  queue(o.email, { subject: `Order ${o.invoice} received`, lines: [hello(o), pay ? "Thank you for your order. You can pay now from your invoice page." : "Thank you for your order. We are confirming the price and stock. You pay nothing until we confirm."],
    items: table(o), button: link(o, pay ? "Open invoice and pay" : "See your order") });
  mailStaff(`New order ${o.invoice}`, [`${o.name}, +${o.phone}`, pay ? "Waiting for the customer to pay." : "Confirm the price and stock so the customer can pay."], table(o));
}
/** After a status change by staff or a payment. `note` is what the customer reads on the tracking page. */
export function mailStatus(o: Order, note: string) {
  const news = {
    awaiting_payment: [`Order ${o.invoice} is ready to pay`, "Open invoice and pay"], paid: [`Payment received for ${o.invoice}`, "Track your order"],
    shipped: [`Order ${o.invoice} is on the way`, "Track your order"], out_for_delivery: [`Order ${o.invoice} arrives soon`, "Track your order"], ready: [`Order ${o.invoice} is ready to collect`, "See your order"],
    delivered: [`Order ${o.invoice} is ${statusLabel("delivered", o.fulfilment).toLowerCase()}`, "See your order"], cancelled: [`Order ${o.invoice} is cancelled`, "See your order"],
  }[o.status as string];
  if (!news) return;
  const pickup = o.status === "ready" ? settings().pickupAddress : "";
  const facts = [["Carried by", o.courier], ["Waybill or plate", o.courierRef], [o.fulfilment === "pickup" ? "Ready on" : "Expected arrival", o.eta]].filter(([, v]) => v) as [string, string][];
  queue(o.email, { subject: news[0], lines: [hello(o), note || `Status: ${statusLabel(o.status, o.fulfilment)}.`, ...(pickup ? [`Collect it at: ${pickup}`] : [])],
    items: o.status === "awaiting_payment" || o.status === "paid" ? table(o) : ["shipped", "out_for_delivery", "ready"].includes(o.status) && facts.length ? facts : undefined, button: link(o, news[1]) });
}
function mailStaff(subject: string, lines: string[], items?: [string, string][]) {
  queue(settings().alertEmail, { subject, lines, items, button: { label: "Open the store admin", path: "/admin/store" } });
}
export const mailClaimed = (o: Order, p: Pick<OrderPayment, "method" | "amount" | "reference">) =>
  mailStaff(`Check a payment for ${o.invoice}`, [`${o.name}, +${o.phone}, says they paid. Look for it before you accept it.`], [["Paid by", PAY_METHODS[p.method]], ["Amount", tzs(p.amount)], ["Reference", p.reference]]);
export const mailPaidOnline = (o: Order) => mailStaff(`${o.invoice} is paid online`, [`${o.name}, +${o.phone}`, "The order is ready to prepare."], table(o));
export const mailReset = (c: { name: string; email: string }, path: string, expiresAt: number) =>
  queue(c.email, { subject: "Set a new password", lines: [`Hello ${c.name},`, "Someone asked for a new password for your DELVE store account. If it was you, use this link within one hour. It works once."],
    button: { label: "Set a new password", path }, foot: "If you did not ask for this, ignore this email. Your password stays the same." }, expiresAt);

// ---------- sending ----------
/** `final`: Resend will never accept this message, so do not try again. */
class SendError extends Error { final: boolean; constructor(message: string, final: boolean) { super(message); this.final = final; } }
async function send(m: { id: string; recipient: string; subject: string; text: string; html: string }) {
  const c = config(), res = await fetch(`${process.env.RESEND_BASE_URL || "https://api.resend.com"}/emails`, {
    method: "POST", signal: AbortSignal.timeout(20_000), cache: "no-store",
    headers: { authorization: `Bearer ${c.key}`, "content-type": "application/json", "user-agent": "store-mailer/1.0", "idempotency-key": m.id },
    body: JSON.stringify({ from: c.from, to: [m.recipient], subject: m.subject, text: m.text, html: m.html }),
  });
  if (res.ok) return;
  const why = await res.json().catch(() => null) as { message?: string } | null;
  // 401/403 (key or domain not set up yet) and 429 can be fixed without changing the message: keep trying.
  throw new SendError(`${res.status} ${why?.message ?? ""}`.trim().slice(0, 300), [400, 422].includes(res.status));
}
/** Straight away, so the admin sees what Resend answered. */
export async function sendTest(to: string) {
  await send({ id: randomUUID(), recipient: to, subject: "Test email from your store", ...render({ subject: "Test email from your store", lines: ["Email works. Customers can now get order updates."] }) });
}

const g = globalThis as unknown as { __delveMail?: { busy: boolean } };
async function tick(state: { busy: boolean }) {
  if (state.busy || !emailReady()) return;
  state.busy = true;
  try {
    const now = Date.now();
    // The text is dropped once a message is finished: it can hold a password link.
    run("UPDATE emails SET status='failed',text='',html='',error=CASE error WHEN '' THEN 'Not sent in time' ELSE error END WHERE status='waiting' AND expiresAt<=?", now);
    run("DELETE FROM emails WHERE createdAt<?", now - 30 * DAY);
    for (const m of all<{ id: string; recipient: string; subject: string; text: string; html: string; tries: number }>("SELECT id,recipient,subject,text,html,tries FROM emails WHERE status='waiting' AND nextAt<=? ORDER BY seq LIMIT 20", now)) {
      try {
        await send(m);
        run("UPDATE emails SET status='sent',text='',html='',error='',tries=tries+1 WHERE id=?", m.id);
      } catch (e) {
        const error = (e as Error).message, wait = RETRY[m.tries];
        console.error("[store] email not sent:", error);
        if (wait === undefined || (e instanceof SendError && e.final)) run("UPDATE emails SET status='failed',text='',html='',error=?,tries=tries+1 WHERE id=?", error, m.id);
        else run("UPDATE emails SET error=?,tries=tries+1,nextAt=? WHERE id=?", error, Date.now() + wait, m.id);
      }
    }
  } catch (e) { console.error("[store] email worker:", (e as Error).message); } finally { state.busy = false; }
}
/** Safe to call often. Runs from boot (instrumentation.ts), so messages waiting before a restart still go out. */
export function startEmail() {
  if (g.__delveMail || !emailReady()) return;
  const state = g.__delveMail = { busy: false };
  setInterval(() => void tick(state), 2000).unref();
}
