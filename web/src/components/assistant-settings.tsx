"use client";
import { useState } from "react";
import type { AssistantInfo } from "@/lib/assistant";
import { api, errMsg } from "@/lib/client";
import { Ring } from "./bits";
import { useStore } from "./store";
import { useApi } from "./use-api";
import { Card, Loading, Notice, Toggle } from "./ui";

/** Delve AI always answers from the records. Whether Claude may help as well is the owner's choice. */
export function AssistantSettings() {
  const s = useStore(), { data } = useApi<AssistantInfo>("/assistant"), [now, setNow] = useState<AssistantInfo | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(""), i = now ?? data;
  const go = async (on: boolean) => { setBusy(true); setErr(""); try { setNow(await api<AssistantInfo>("/assistant", { method: "PUT", body: { on } })); } catch (e) { setErr(errMsg(e)); } setBusy(false); };
  return (
    <Card>
      <div className="flex items-start justify-between gap-4"><h2 id="delve-ai" className="flex scroll-mt-24 items-center gap-3 text-lg font-semibold"><Ring size={28} />Delve AI</h2>{s.me?.role === "owner" && i?.offered && <Toggle checked={i.on} disabled={busy} label="Let Claude answer" onChange={(v) => void go(v)} />}</div>
      <p className="mt-2 max-w-prose text-sm text-signal">Delve AI answers questions about sales, stock, staff and costs from your own records. That always works and stays on this server.</p>
      {!i ? <Loading /> : i.offered ? <p className="mt-2 max-w-prose text-sm text-signal">{i.on ? "Claude is on." : "Claude is off."} With Claude on, it also answers general questions, and questions that need thought. Questions, and the totals needed to answer them, are then sent to Anthropic, the company behind Claude. Single orders, guests and payments are not.</p>
        : <p className="mt-2 max-w-prose text-sm text-signal">General questions need Claude, which is not set up on this server yet. DELVE can add it.</p>}
      {err && <div className="mt-3"><Notice tone="crit">{err}</Notice></div>}
    </Card>
  );
}
