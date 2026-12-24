// Pesapal API 3.0 hosted checkout (developer.pesapal.com): the customer pays on Pesapal's page, by mobile money or card.
// Neither the browser return nor the notification proves payment: only `transactionStatus` does.
import { get, run } from "./db.ts";

const LIVE = "https://pay.pesapal.com/v3", SANDBOX = "https://cybqa.pesapal.com/pesapalv3";
function config() {
  const { PESAPAL_CONSUMER_KEY: key, PESAPAL_CONSUMER_SECRET: secret, PUBLIC_SERVER_URL: site } = process.env;
  if (!key || !secret || !site) return null;
  return { key, secret, site: site.replace(/\/$/, ""), base: process.env.PESAPAL_BASE_URL || (process.env.PESAPAL_ENV === "sandbox" ? SANDBOX : LIVE) };
}
export const onlineReady = () => !!config();
/** Test keys take fake cards: the admin must see that no real money moves. */
export const onlineTestMode = () => onlineReady() && process.env.PESAPAL_ENV === "sandbox";

let token: { value: string; until: number; key: string } | undefined;
async function call<T>(path: string, body?: object, authorize = true): Promise<T> {
  const c = config();
  if (!c) throw new Error("Pesapal is not configured");
  if (authorize && (!token || token.key !== c.key || token.until < Date.now() + 60_000)) {
    const t = await call<{ token: string; expiryDate: string }>("/api/Auth/RequestToken", { consumer_key: c.key, consumer_secret: c.secret }, false);
    token = { value: t.token, until: Math.min(Date.parse(t.expiryDate) || 0, Date.now() + 300_000), key: c.key };
  }
  const res = await fetch(c.base + path, {
    method: body ? "POST" : "GET", signal: AbortSignal.timeout(20_000), cache: "no-store",
    headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}), ...(authorize ? { authorization: `Bearer ${token!.value}` } : {}) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => null) as (T & { status?: string | number; error?: { code?: string; message?: string } | null }) | null;
  // Pesapal reports failures inside an HTTP 200.
  if (!res.ok || !data || (String(data.status) !== "200" && !(data as { payment_status_description?: string }).payment_status_description)) {
    if (res.status === 401 || res.status === 500) token = undefined;
    throw new Error(`Pesapal ${path.split("?")[0]}: ${data?.error?.code || data?.error?.message || res.status}`);
  }
  return data;
}

/** Pesapal needs our notification address once; its id is kept per environment and address. */
async function ipnId() {
  const c = config()!, url = `${c.site}/api/v1/store/pesapal`, key = `ipn:${c.base}:${c.key.slice(0, 8)}:${url}`;
  const saved = get<{ value: string }>("SELECT value FROM settings WHERE key=?", key);
  if (saved) return saved.value;
  const r = await call<{ ipn_id: string }>("/api/URLSetup/RegisterIPN", { url, ipn_notification_type: "GET" });
  run("INSERT OR REPLACE INTO settings VALUES(?,?)", key, r.ipn_id);
  return r.ipn_id;
}
export async function submitOrder(o: { id: string; amount: number; invoice: string; name: string; phone: string; email: string }) {
  const [first, ...rest] = o.name.split(/\s+/), site = config()!.site;
  const r = await call<{ order_tracking_id: string; redirect_url: string }>("/api/Transactions/SubmitOrderRequest", {
    id: o.id, currency: "TZS", amount: o.amount, description: `Invoice ${o.invoice}`, notification_id: await ipnId(),
    callback_url: `${site}/hardware/orders/${o.invoice}?paid=check`, cancellation_url: `${site}/hardware/orders/${o.invoice}`,
    billing_address: { phone_number: o.phone, country_code: "TZ", first_name: first, last_name: rest.join(" "), ...(o.email ? { email_address: o.email } : {}) },
  });
  return { trackingId: r.order_tracking_id, redirectUrl: r.redirect_url };
}
export interface TransactionStatus { status_code: 0 | 1 | 2 | 3; amount: number; currency: string; merchant_reference: string; confirmation_code: string; payment_method: string; description: string }
export const transactionStatus = (trackingId: string) => call<TransactionStatus>(`/api/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(trackingId)}`);
