"use client";
import { useState } from "react";
import { api, errMsg } from "@/lib/client";
import { isRelayUrl, RELAY_ZONE } from "@/lib/relay";
import type { Business } from "@/lib/types";
import { useStore } from "./store";
import { Button, Card, Confirm, Field, Input, Notice } from "./ui";

/** The small computer in the café that passes orders to the kitchen while the internet is down. Only the owner sees and changes this. */
export function RelaySettings({ now }: { now: Business["relay"] }) {
  const s = useStore(), [url, setUrl] = useState(now?.url ?? ""), [secret, setSecret] = useState(""), [busy, setBusy] = useState(false), [ask, setAsk] = useState<"key" | "off" | null>(null);
  const [msg, setMsg] = useState<{ tone: "teal" | "crit"; text: string } | null>(null), clean = url.trim().replace(/\/$/, "").toLowerCase();
  if (s.me?.role !== "owner") return null;
  async function go(off: boolean) {
    setAsk(null);
    if (!off && !isRelayUrl(clean, process.env.NODE_ENV !== "production")) return setMsg({ tone: "crit", text: `The address looks like https://yourcafe.${RELAY_ZONE}:8443` });
    setBusy(true); setMsg(null); setSecret("");
    try {
      const r = await api<{ secret?: string }>("/relay", off ? { method: "DELETE" } : { method: "PUT", body: { url: clean } });
      setSecret(r.secret ?? ""); if (off) setUrl("");
      setMsg({ tone: "teal", text: off ? "The local relay is off." : "Saved. Put this key in the relay now: it is shown only once." });
    } catch (e) { setMsg({ tone: "crit", text: errMsg(e) }); }
    setBusy(false);
  }
  return (
    <Card>
      <h2 id="relay" className="scroll-mt-24 text-lg font-semibold">Local relay</h2>
      <p className="mb-5 max-w-prose text-sm text-signal">A small computer in your café that passes orders to the kitchen when the internet is down. It works with DELVE POS in the browser, not yet with the Android app. Devices must use the café’s own Wi-Fi.</p>
      <div className="grid max-w-xl gap-4">
        <Field label="Relay address" hint={now ? "Orders are passed on through this address." : "Not set up yet."}>{(id, d) => <Input id={id} aria-describedby={d} value={url} onChange={(e) => { setUrl(e.target.value); setMsg(null); }} placeholder={`https://yourcafe.${RELAY_ZONE}:8443`} inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={200} />}</Field>
        {secret && <div className="rounded-xl border border-line p-4"><p className="mb-1 text-sm text-signal">Relay key (RELAY_SECRET)</p><code className="block break-all select-all">{secret}</code><Button className="mt-3" onClick={() => void navigator.clipboard?.writeText(secret).then(() => setMsg({ tone: "teal", text: "Key copied." })).catch(() => setMsg({ tone: "crit", text: "Select the key and copy it." }))}>Copy key</Button></div>}
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <div className="flex flex-wrap gap-2"><Button variant="primary" busy={busy} disabled={!clean} onClick={() => (now ? setAsk("key") : void go(false))}>{now ? "Save and make a new key" : "Set up the relay"}</Button>{now && <Button variant="ghost" onClick={() => setAsk("off")}>Turn off</Button>}</div>
      </div>
      {ask && <Confirm title={ask === "off" ? "Turn the local relay off?" : "Make a new key?"} message={ask === "off" ? "Without internet, orders will wait on each device again." : "The relay stops passing orders on until it has the new key."} action={ask === "off" ? "Turn off" : "Make a new key"} onConfirm={() => void go(ask === "off")} onClose={() => setAsk(null)} />}
    </Card>
  );
}
