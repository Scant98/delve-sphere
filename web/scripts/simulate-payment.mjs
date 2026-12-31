#!/usr/bin/env node
// Plays the mobile money provider: sends a signed report that money arrived. No money moves. Use it with a test business only: a report that matches settles a real bill.
//   DELVE_KEY=<key from Settings> node scripts/simulate-payment.mjs --url http://localhost:3000 --code DEMO --amount 18000 --account 123456 [--method mpesa] [--ref TEST123] [--times 2]
import { createHmac, randomBytes } from "node:crypto";
const a = Object.fromEntries(process.argv.slice(2).join(" ").split("--").filter(Boolean).map((x) => { const [k, ...v] = x.trim().split(" "); return [k, v.join(" ")]; }));
const key = process.env.DELVE_KEY;
if (!key || !a.code || !Number(a.amount)) { console.error("Needs DELVE_KEY, --code and --amount. See the top of this file."); process.exit(1); }
const body = JSON.stringify({ method: a.method || "mpesa", reference: a.ref || `TEST${randomBytes(4).toString("hex").toUpperCase()}`, amount: Number(a.amount), account: a.account || undefined, payer: "Simulated" });
for (let i = 0; i < (Number(a.times) || 1); i++) {
  const ts = Date.now(), r = await fetch(`${(a.url || "http://localhost:3000").replace(/\/$/, "")}/api/v1/payments/notify`, { method: "POST", body, headers: { "content-type": "application/json", "x-delve-business": a.code, "x-delve-timestamp": String(ts), "x-delve-signature": "sha256=" + createHmac("sha256", key).update(`${ts}.${body}`).digest("hex") } });
  console.log(r.status, await r.text());
}
