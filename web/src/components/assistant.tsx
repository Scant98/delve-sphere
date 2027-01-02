"use client";
// Delve AI: one button on every page of the back office, and a quiet panel. The figures come from the server (server/facts.ts); this only asks and shows.
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import type { Answer, Step, Turn } from "@/lib/assistant";
import { downloadCsv } from "@/lib/client";
import { Ring } from "./bits";
import { useStore } from "./store";
import { cx } from "./ui";

type Said = { id: number; me: string } | { id: number; me?: undefined; a: Answer };
interface State { open: boolean; list: Said[]; busy: boolean; text: string; look: string }
const START: State = { open: false, list: [], busy: false, text: "", look: "" };
let state = START, stop: AbortController | null = null, count = 0;
const subs = new Set<() => void>(), set = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

const turns = (l: Said[]): Turn[] => l.slice(-8).map((x, i, all) => (x.me !== undefined ? { role: "user", text: x.me, general: !!(all[i + 1] as { a?: Answer } | undefined)?.a?.general } : { role: "assistant", text: x.a.text.slice(0, 2000), general: !!x.a.general }));
async function ask(question: string) {
  const q = question.trim().slice(0, 400);
  if (!q || state.busy) return;
  const history = turns(state.list), ctl = (stop = new AbortController());
  set({ open: true, list: [...state.list, { id: ++count, me: q }], busy: true, text: "", look: "" });
  let a: Answer = { text: "That did not work. Check the internet and try again.", help: true };
  try {
    const r = await fetch("/api/v1/assistant", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q, history }), signal: ctl.signal });
    if (!r.ok || !r.body) { if (r.status === 401) location.reload(); throw new Error(String(r.status)); }
    const read = r.body.pipeThrough(new TextDecoderStream()).getReader(); let rest = "";
    for (;;) {
      const { done, value } = await read.read(); if (done) break;
      const lines = (rest + value).split("\n"); rest = lines.pop()!;
      for (const l of lines) { const s = JSON.parse(l) as Step; if (s.step === "look") set({ look: s.topic, text: "" }); else if (s.step === "text") set({ text: s.text }); else a = s.answer; }
    }
  } catch { if (ctl.signal.aborted) a = { text: state.text ? `${state.text}\n(Stopped.)` : "Stopped.", general: true }; }
  if (stop === ctl) stop = null;
  set({ list: [...state.list, { id: ++count, a }], busy: false, text: "", look: "" });
}
/** Opens the panel with a question, from anywhere. */
export const askDelve = (q: string) => void ask(q);

const Ic = ({ d, className }: { d: string; className?: string }) => <svg viewBox="0 0 24 24" className={cx("size-4 shrink-0", className)} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const D = { bell: "M12 20.500a8.500 8.500 0 1 0 0-17 8.500 8.500 0 0 0 0 17zM12 7.500V12l3 2", bar: "M5 20v-9M12 20V4M19 20v-6", line: "m3 16 6-6 4 4 8-8m-5 0h5v5", bag: "M5 8h14l-1 12H6zM9 8a3 3 0 0 1 6 0", eye: "M12 3 21 19H3zM12 9.500v4M12 16.500v.1", star: "m12 4 2.400 5 5.600.7-4.100 3.800 1.100 5.500-5-2.800-5 2.800 1.100-5.500L4 9.700 9.600 9z", up: "M12 19V5m-6 6 6-6 6 6", slash: "M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4zM13.500 8l-3 8", x: "M6 6l12 12M18 6 6 18", new: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4", again: "M20 11a8 8 0 0 0-14-4.500L4 9m0-5v5h5M4 13a8 8 0 0 0 14 4.500L20 15m0 5v-5h-5", copy: "M9 11.500A2.500 2.500 0 0 1 11.500 9h6a2.500 2.500 0 0 1 2.500 2.500v6a2.500 2.500 0 0 1-2.500 2.500h-6A2.500 2.500 0 0 1 9 17.500zM5 15H4V6a2 2 0 0 1 2-2h9v1", file: "M6 3h8l4 4v14H6zM14 3v4h4" };
const CHIPS: [string, string, string, boolean?][] = [["Needs me", "What needs me today?", D.bell, true], ["Sales", "How much did we make yesterday?", D.bar], ["Forecast", "What do you expect for the next 7 days?", D.line], ["What to buy", "How much stock should I buy?", D.bag], ["Checks", "Are there unusual discounts or voids?", D.eye], ["Best sellers", "What sells best?", D.star]];
const MORE = ["Why did sales change this week?", "When are we busiest?", "Compare this month with the one before", "Who sold the most this week?", "What sells worst?", "Make the weekly report", "Give me ideas to fill a quiet Monday"];

function Shown({ a }: { a: Answer }) {
  const [all, setAll] = useState(false), rows = a.table?.rows ?? [], few = !all && rows.length > 7 ? rows.slice(0, 5) : rows, top = Math.max(1, ...(a.bars ?? []).map((b) => b.value)), high = Math.max(1, ...(a.pairs ?? []).flatMap((p) => [p.now, p.before])), wide = !!(a.figures || a.table || a.bars || a.pairs);
  return (
    <div className={cx("dv-say", wide && "w-full")}>
      {a.claude && <p className="mb-0.5 text-xs text-teal-hi">Claude</p>}
      <p className="whitespace-pre-line">{a.text}</p>
      {a.figures && <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">{a.figures.map((f) => <div key={f.label}><dt className="text-xs text-signal">{f.label}</dt><dd className="tnum text-[0.9375rem]">{f.value}</dd></div>)}</dl>}
      {a.bars && <ul className="mt-3 space-y-1.5">{a.bars.map((b) => <li key={b.label} className="grid grid-cols-[34%_1fr_auto] items-center gap-2 text-xs"><span className="truncate">{b.label}</span><span className="h-1.5 rounded-full bg-raised"><span className="block h-full rounded-full bg-teal" style={{ width: `${Math.max(2, b.value / top * 100)}%` }} /></span><span className="tnum text-right">{b.text}</span></li>)}</ul>}
      {a.pairs && <><ul className="mt-3 flex h-20 items-end gap-2">{a.pairs.map((p) => <li key={p.label} className="flex h-full flex-1 flex-col justify-end gap-1 text-center text-[0.6875rem] text-signal" title={`${p.label}: ${p.now.toLocaleString("en-US")} (${p.before.toLocaleString("en-US")})`}><span className="flex flex-1 items-end justify-center gap-0.5"><i aria-hidden="true" className="tube block w-1.5" style={{ height: `${Math.max(2, p.before / high * 100)}%`, background: "var(--chart-5)" }} /><i aria-hidden="true" className="tube block w-2.5" style={{ height: `${Math.max(2, p.now / high * 100)}%`, background: "var(--chart-1)" }} /></span>{p.label}</li>)}</ul><p className="mt-1.5 text-[0.6875rem] text-signal">Dark: last 7 days. Light: the 7 before.</p></>}
      {a.table && rows.length > 0 && <div className="mt-3 overflow-x-auto"><table className="w-full text-[0.8125rem]"><thead className="text-xs text-signal"><tr>{a.table.head.map((h, i) => <th key={i} scope="col" className={cx("py-1 font-light", i ? "pl-3 text-right" : "text-left")}>{h}</th>)}</tr></thead><tbody className="divide-y divide-line">{few.map((r, k) => <tr key={k}>{r.map((c, i) => i ? <td key={i} className="tnum py-1.5 pl-3 text-right">{c}</td> : <th key={i} scope="row" className="py-1.5 text-left font-normal">{c}</th>)}</tr>)}</tbody></table>
        <p className="mt-1 flex gap-4">{few.length < rows.length && <button type="button" className="dv-link" onClick={() => setAll(true)}>Show all {rows.length}</button>}<button type="button" className="dv-link" onClick={() => downloadCsv("delve-ai.csv", [a.table!.head, ...rows])}>Save</button></p></div>}
      {a.links && <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">{a.links.map((l) => <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="text-teal-hi underline underline-offset-2">{l.title || new URL(l.url).hostname}</a>)}</p>}
      {a.go && <Link href={a.go.href} onClick={() => { if (innerWidth < 900) set({ open: false }); }} className="dv-link mt-1">{a.go.label}</Link>}
      {a.source && <p className="mt-1.5 text-[0.6875rem] text-signal">{a.source}</p>}
      {a.help && <p className="mt-1 flex flex-col items-start">{MORE.slice(0, 3).map((q) => <button key={q} type="button" className="dv-link text-left" onClick={() => void ask(q)}>{q}</button>)}</p>}
    </div>
  );
}
function Mine({ x, edit }: { x: { id: number; me: string }; edit: (t: string) => void }) {
  const cut = () => state.list.slice(0, state.list.findIndex((y) => y.id === x.id)), [done, setDone] = useState(false);
  const tool = (d: string, label: string, go: () => void) => <button type="button" aria-label={label} title={label} onClick={go}><Ic d={d} className="size-3.5" /></button>;
  return <div className="dv-me"><p>{x.me}</p><span className="dv-tools" data-no-glass="">{tool(D.new, "Edit", () => { if (!state.busy) { set({ list: cut() }); edit(x.me); } })}{tool(D.again, "Ask again", () => { if (!state.busy) { set({ list: cut() }); void ask(x.me); } })}{tool(D.copy, done ? "Copied" : "Copy", () => void navigator.clipboard?.writeText(x.me).then(() => setDone(true), () => {}))}</span></div>;
}
function Pop({ label, children, up }: { label: ReactNode; children: ReactNode; up?: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => { const off = (e: PointerEvent) => { if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false; }; document.addEventListener("pointerdown", off); return () => document.removeEventListener("pointerdown", off); }, []);
  return <details ref={ref} className={up ? undefined : "relative"} onKeyDown={(e) => { if (e.key === "Escape" && ref.current?.open) { e.preventDefault(); e.stopPropagation(); ref.current.open = false; ref.current.querySelector("summary")?.focus(); } }}>{label}<div className={cx("dv-pop", up && "up")} onClick={() => { if (ref.current) ref.current.open = false; }}>{children}</div></details>;
}

export function Assistant() {
  const s = useStore(), st = useSyncExternalStore(sub, () => state, () => START), box = useRef<HTMLDialogElement>(null), field = useRef<HTMLInputElement>(null), log = useRef<HTMLDivElement>(null), [text, setText] = useState(""), who = s.me?.id;
  // Someone else signed in: the conversation was not theirs.
  useEffect(() => () => { stop?.abort(); state = START; }, [who]);
  useEffect(() => { const d = box.current; if (!d) return; if (st.open && !d.open) { d.showModal(); field.current?.focus(); } else if (!st.open && d.open) d.close(); }, [st.open]);
  useEffect(() => { const l = log.current; if (!l) return; const mine = l.querySelector<HTMLElement>(".dv-me:last-of-type"), last = st.list.at(-1); if (!st.busy && last && last.me === undefined) { const q = [...l.querySelectorAll<HTMLElement>(".dv-me")].at(-1); l.scrollTo({ top: q ? q.offsetTop - 12 : 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); } else { void mine; l.scrollTop = l.scrollHeight; } }, [st.list, st.busy, st.text]);
  const send = (e: FormEvent) => { e.preventDefault(); if (!text.trim() || st.busy) return; void ask(text); setText(""); };
  const edit = (t: string) => { setText(t); field.current?.focus(); };
  return (
    <>
      <button type="button" className="dv-fab lg no-print" aria-label="Ask Delve AI" aria-haspopup="dialog" onClick={() => set({ open: true })}><Ring size={38} /></button>
      <dialog ref={box} className="dv-panel" aria-label="Delve AI" onCancel={(e) => { e.preventDefault(); set({ open: false }); }} onClose={() => { if (state.open) set({ open: false }); }} onClick={(e) => { if (e.target === box.current) set({ open: false }); }}>
        <div className="dv-in">
          <header className="flex items-center gap-1 py-2 pr-2 pl-4">{st.list.length > 0 && <Ring size={28} go={st.busy} />}<span className="flex-1" />
            {st.list.length > 0 && <button type="button" className="dv-icon" aria-label="New conversation" title="New conversation" onClick={() => { stop?.abort(); set({ list: [] }); field.current?.focus(); }}><Ic d={D.new} className="size-5" /></button>}
            <button type="button" className="dv-icon" aria-label="Close" onClick={() => set({ open: false })}><Ic d={D.x} className="size-5" /></button></header>
          <div ref={log} className="dv-log" role="log" aria-live="polite">
            {!st.list.length ? <div className="m-auto pb-[9%] text-center"><Ring size={46} className="mx-auto mb-5" /><p className="text-[0.9375rem] text-signal">Hi {s.me?.name},</p><h2 className="mt-0.5 text-lg font-normal">How can I help?</h2><p className="mt-1 mb-5 text-signal">Ask about your business, or anything else.</p>
              <div className="flex flex-wrap justify-center gap-2">{CHIPS.map(([l, q, d, gold]) => <button key={l} type="button" className="dv-chip" onClick={() => void ask(q)}><Ic d={d} className={gold ? "dv-gold" : "text-teal-hi"} />{l}</button>)}</div></div>
              : st.list.map((x) => (x.me !== undefined ? <Mine key={x.id} x={x} edit={edit} /> : <Shown key={x.id} a={x.a} />))}
            {st.busy && <div className="dv-say" role="status" aria-label="Working on it">{st.text ? <p className="whitespace-pre-line">{st.text}</p> : <>{st.look && <span className="mr-2 text-xs text-signal">Reading: {st.look}</span>}<span className="dv-dots"><i /><i /><i /></span></>}<button type="button" className="dv-link ml-3" onClick={() => stop?.abort()}>Stop</button></div>}
          </div>
          <form className="dv-ask" onSubmit={send}>
            <div className="flex items-center pr-1.5 pl-3.5"><input ref={field} value={text} onChange={(e) => setText(e.target.value)} maxLength={400} autoComplete="off" enterKeyHint="send" placeholder="Ask me anything" aria-label="Your question" /><button type="submit" className="dv-icon" aria-label="Send" disabled={!text.trim() || st.busy}><Ic d={D.up} className="size-[1.125rem]" /></button></div>
            <div className="flex justify-end px-1.5 pb-1"><Pop up label={<summary className="dv-small"><Ic d={D.slash} className="size-3.5" />Shortcuts</summary>}>{[...CHIPS.map((c) => c[1]), ...MORE].map((q) => <button key={q} type="button" onClick={() => void ask(q)}>{q}</button>)}</Pop></div>
          </form>
        </div>
      </dialog>
    </>
  );
}
