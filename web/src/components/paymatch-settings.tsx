"use client";
import { useState } from "react";
import { api, errMsg } from "@/lib/client";
import { useStore } from "./store";
import { Button, Card, Confirm, Notice } from "./ui";

/** Lets a mobile money provider's connection tell DELVE that money arrived. Only the owner sees this: whoever has the key can settle bills. */
export function ConfirmationSettings({ on, code }: { on: boolean; code: string }) {
  const s = useStore(), [secret, setSecret] = useState(""), [busy, setBusy] = useState(false), [ask, setAsk] = useState<"key" | "off" | null>(null), [msg, setMsg] = useState<{ tone: "teal" | "crit"; text: string } | null>(null);
  if (s.me?.role !== "owner") return null;
  async function go(off: boolean) {
    setAsk(null); setBusy(true); setMsg(null); setSecret("");
    try { const r = await api<{ secret?: string }>("/payments/confirmations", { method: off ? "DELETE" : "PUT" }); setSecret(r.secret ?? ""); setMsg({ tone: "teal", text: off ? "Turned off. Cashiers confirm payments by hand." : "Turned on. Give this key to the connection now: it is shown only once." }); }
    catch (e) { setMsg({ tone: "crit", text: errMsg(e) }); }
    setBusy(false);
  }
  return (
    <Card>
      <h2 id="confirmations" className="scroll-mt-24 text-lg font-semibold">Mobile money confirmations</h2>
      <p className="mb-5 max-w-prose text-sm text-signal">When a customer pays by mobile money, the till can wait until the provider says the money arrived, and then close the bill by itself. This needs a connection to your provider, which you arrange with them. Without it, the cashier looks at the business phone and types the transaction ID.</p>
      <div className="grid max-w-xl gap-4">
        <p className="font-medium">{on ? "On. Reports signed with the current key are accepted." : "Off."}</p>
        {secret && <div className="rounded-xl border border-line p-4"><p className="mb-1 text-sm text-signal">Business code</p><p className="mb-3 font-medium">{code}</p><p className="mb-1 text-sm text-signal">Key</p><code className="block break-all select-all">{secret}</code><Button className="mt-3" onClick={() => void navigator.clipboard?.writeText(secret).then(() => setMsg({ tone: "teal", text: "Key copied." })).catch(() => setMsg({ tone: "crit", text: "Select the key and copy it." }))}>Copy key</Button></div>}
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <div className="flex flex-wrap gap-2"><Button variant={on ? "secondary" : "primary"} busy={busy} onClick={() => (on ? setAsk("key") : void go(false))}>{on ? "Make a new key" : "Turn on"}</Button>{on && <Button variant="ghost" onClick={() => setAsk("off")}>Turn off</Button>}</div>
      </div>
      {ask && <Confirm title={ask === "off" ? "Turn confirmations off?" : "Make a new key?"} message={ask === "off" ? "Bills will no longer close by themselves when mobile money arrives." : "The connection stops working until it has the new key."} action={ask === "off" ? "Turn off" : "Make a new key"} onConfirm={() => void go(ask === "off")} onClose={() => setAsk(null)} />}
    </Card>
  );
}
