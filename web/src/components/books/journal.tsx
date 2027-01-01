"use client";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useEffect, useState } from "react";
import { downloadCsv } from "@/lib/client";
import { LINE_LABEL, LINES, SOURCES, type Account, type AccountLedger, type BooksInfo, type Entry, type Line, type Source } from "@/lib/books";
import { useApi } from "../use-api";
import { Status } from "../office-bits";
import { Button, Card, cx, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select } from "../ui";
import { BooksGate, DateField, fmtDay, FormShell, Head, MoneyInput, num, parseMoney, Sub, Table, Tabs, Td, Th, useSubmit } from "./bits";

type Info = BooksInfo & { from: string };
const TABS = [["entries", "Entries"], ["account", "Account"], ["new", "New entry"]] as const;
type Tab = (typeof TABS)[number][0];
const SOURCE_LABEL: Record<Source, string> = {
  sales: "Sales", manual: "Journal entry", money: "Money in or out", transfer: "Transfer", bill: "Supplier bill", bill_payment: "Bill payment", count: "Money count", stock: "Stock count",
  payroll: "Payroll", asset: "Equipment bought", depreciation: "Depreciation", disposal: "Equipment sold", vat: "VAT return", tax: "Income tax", opening: "Opening balances", reversal: "Reversal",
};
const canReverse = (e: Entry) => !e.reversedBy && e.source !== "sales" && e.source !== "opening" && e.source !== "reversal";
const debits = (e: Entry) => e.lines.reduce((t, l) => t + Math.max(l.amount, 0), 0);
const dr = (n: number) => (n > 0 ? num(n) : ""), cr = (n: number) => (n < 0 ? num(-n) : "");
/** Assets and expenses run on the debit side; everything else on the credit side. Same as the statements. */
const natural = (a: Account, n: number) => (n === 0 ? 0 : a.type === "ASSET" || a.type === "EXPENSE" ? n : -n);

export function JournalView() {
  return <Suspense fallback={<Loading />}><BooksGate>{(info, reload) => <Inner info={info} reloadInfo={reload} />}</BooksGate></Suspense>;
}

function Inner({ info, reloadInfo }: { info: Info; reloadInfo: () => void }) {
  const sp = useSearchParams();
  const set = (patch: Record<string, string>) => {
    const q = new URLSearchParams(window.location.search);   // `sp` can lag behind two quick changes
    for (const [k, v] of Object.entries(patch)) q.set(k, v);
    window.history.replaceState(null, "", `?${q}`);
  };
  const tab: Tab = TABS.find(([t]) => t === sp.get("tab"))?.[0] ?? (sp.get("code") ? "account" : "entries");
  const [open, setOpen] = useState<string | null>(null);
  const [reversing, setReversing] = useState<Entry | null>(null);
  const [done, setDone] = useState("");
  const [nonce, setNonce] = useState(0);
  const changed = (msg: string) => { setDone(msg); setNonce((n) => n + 1); reloadInfo(); };

  return (
    <>
      <PageHeader title="Journal" sub="Every entry behind the statements. Entries are never changed, only reversed." />
      <div className="space-y-5">
      <Tabs tabs={TABS} value={tab} onChange={(t) => { setDone(""); set({ tab: t }); }} />
      {done && <Notice tone="teal">{done}</Notice>}
      {tab === "entries" ? <Entries info={info} nonce={nonce} onOpen={setOpen} onReverse={setReversing} />
        : tab === "account" ? <AccountTab info={info} nonce={nonce} code={sp.get("code") ?? ""} from={sp.get("from") ?? ""} to={sp.get("to") ?? ""} set={set} onOpen={setOpen} />
        : <NewEntry info={info} onDone={(memo) => changed(`Posted: ${memo}`)} />}
      </div>
      {open && <EntryModal key={open} id={open} onOpen={setOpen} onClose={() => setOpen(null)} onReverse={(e) => { setOpen(null); setReversing(e); }} />}
      {reversing && <ReverseModal entry={reversing} info={info} onClose={() => setReversing(null)} onDone={() => { setReversing(null); changed(`${reversing.ref} reversed.`); }} />}
    </>
  );
}

function AccountSelect({ accounts, value, onChange, any, id, label }: { accounts: Account[]; value: string; onChange: (code: string) => void; any?: string; id?: string; label?: string }) {
  return (
    <Select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{any ?? "Choose an account"}</option>
      {(Object.keys(LINES) as Line[]).map((line) => {
        const list = accounts.filter((a) => a.line === line);
        return list.length > 0 && <optgroup key={line} label={LINE_LABEL[line]}>{list.map((a) => <option key={a.code} value={a.code}>{a.code} {a.name}{a.active ? "" : " (retired)"}</option>)}</optgroup>;
      })}
    </Select>
  );
}

// ---------- entries ----------
const PAGE = 50;
function Entries({ info, nonce, onOpen, onReverse }: { info: Info; nonce: number; onOpen: (id: string) => void; onReverse: (e: Entry) => void }) {
  const [f, setF] = useState({ from: "", to: "", source: "", code: "", q: "" });
  const [text, setText] = useState("");
  const [page, setPage] = useState(0);
  const [shown, setShown] = useState<string | null>(null);
  const put = (patch: Partial<typeof f>) => { setF((p) => ({ ...p, ...patch })); setPage(0); };
  useEffect(() => {
    if (text.trim() === f.q) return;
    const t = setTimeout(() => { setF((p) => ({ ...p, q: text.trim() })); setPage(0); }, 300);
    return () => clearTimeout(t);
  }, [text, f.q]);

  const bad = !!f.from && !!f.to && f.from > f.to;
  const query = new URLSearchParams([...Object.entries(f).filter(([, v]) => v), ["limit", String(PAGE)], ["offset", String(page * PAGE)]]);
  const { data, error, loading, reload } = useApi<{ entries: Entry[]; total: number }>(bad ? null : `/books/entries?${query}`);
  useEffect(() => { if (nonce) reload(); }, [nonce, reload]);
  const filtered = Object.values(f).some(Boolean);

  return (
    <>
      <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-3 xl:grid-cols-5">
        <Field label="From" error={bad ? "After the end date" : undefined}>{(id, d) => <Input id={id} aria-describedby={d} type="date" value={f.from} max={f.to || info.today} onChange={(e) => put({ from: e.target.value })} />}</Field>
        <Field label="To">{(id) => <Input id={id} type="date" value={f.to} min={f.from || undefined} max={info.today} onChange={(e) => put({ to: e.target.value })} />}</Field>
        <Field label="Came from">{(id) => <Select id={id} value={f.source} onChange={(e) => put({ source: e.target.value })}><option value="">Anywhere</option>{SOURCES.map((s) => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}</Select>}</Field>
        <Field label="Account">{(id) => <AccountSelect id={id} accounts={info.accounts} value={f.code} any="Any account" onChange={(code) => put({ code })} />}</Field>
        <div className="col-span-2 xl:col-span-1"><Field label="Find">{(id) => <Input id={id} type="search" maxLength={100} placeholder="Reference or description" value={text} onChange={(e) => setText(e.target.value)} />}</Field></div>
      </div>
      {error && !data ? <ErrorState message={error} onRetry={reload} /> : !data ? <Loading /> : (
        <div aria-busy={loading} className={cx("transition-opacity", loading && "opacity-60")}>
          {error && <div className="mb-4"><Notice tone="crit">{error}</Notice></div>}
          {data.entries.length === 0 ? <Empty>{filtered ? "No entries match." : "Nothing has been posted yet. Sales post themselves when an order is paid."}</Empty> : (
            <Card>
              <Table caption="Journal entries" head={<><Th><span className="sr-only">Show lines</span></Th><Th wide>Date</Th><Th wide>Ref</Th><Th className="max-lg:pl-0">What</Th><Th wide>From</Th><Th right>TZS</Th></>}>
                {data.entries.map((e) => {
                  const on = shown === e.id;
                  return (
                    <Fragment key={e.id}>
                      <tr>
                        <td className="w-px py-1"><Button variant="ghost" small className="-ml-3" aria-expanded={on} aria-label={`${on ? "Hide" : "Show"} lines of ${e.ref}`} onClick={() => setShown(on ? null : e.id)}>
                          <svg viewBox="0 0 24 24" className={cx("size-4 transition-transform", on && "rotate-90")} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
                        </Button></td>
                        <Td wide className="whitespace-nowrap">{fmtDay(e.date)}</Td>
                        <Td wide className="tnum whitespace-nowrap text-signal">{e.ref}</Td>
                        <Td className="max-lg:pl-0"><span className="font-medium">{e.memo}</span>{e.reversedBy && <span className="block"><Status tone="warn">Reversed</Status></span>}<Sub narrow>{fmtDay(e.date)} · {e.ref} · {SOURCE_LABEL[e.source]}</Sub></Td>
                        <Td wide className="whitespace-nowrap text-signal">{SOURCE_LABEL[e.source]}</Td>
                        <Td right strong>{num(debits(e))}</Td>
                      </tr>
                      {on && <tr className="bg-raised"><td colSpan={6} className="pt-3 pb-4"><EntryDetail e={e} onOpen={onOpen} onReverse={onReverse} /></td></tr>}
                    </Fragment>
                  );
                })}
              </Table>
            </Card>
          )}
          {data.total > PAGE && (
            <nav aria-label="Pages" className="mt-4 flex items-center justify-between gap-3">
              <Button disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>Newer</Button>
              <p className="tnum text-sm text-signal">{page * PAGE + 1} to {page * PAGE + data.entries.length} of {data.total.toLocaleString("en-US")}</p>
              <Button disabled={(page + 1) * PAGE >= data.total || loading} onClick={() => setPage(page + 1)}>Older</Button>
            </nav>
          )}
        </div>
      )}
    </>
  );
}

function EntryDetail({ e, onOpen, onReverse }: { e: Entry; onOpen: (id: string) => void; onReverse: (e: Entry) => void }) {
  const other = e.reversalOf ?? e.reversedBy;
  return (
    <div className="space-y-3">
      <Table caption={`Lines of ${e.ref}`} head={<><Th>Account</Th><Th right>Debit</Th><Th right>Credit</Th></>}>
        {e.lines.map((l, i) => (
          <tr key={i}><Td><span className="tnum mr-2 text-xs text-signal">{l.code}</span>{l.name}{l.note && <Sub>{l.note}</Sub>}</Td><Td right>{dr(l.amount)}</Td><Td right>{cr(l.amount)}</Td></tr>
        ))}
      </Table>
      <div className="flex flex-wrap items-center gap-2 text-sm text-signal">
        <span>{e.staffName ? `Posted by ${e.staffName}` : "Posted by the till"}</span>
        {other && <Button small onClick={() => onOpen(other)}>{e.reversalOf ? "See the entry this reverses" : "See the reversal"}</Button>}
        {canReverse(e) && <Button small onClick={() => onReverse(e)}>Reverse</Button>}
      </div>
    </div>
  );
}

function EntryModal({ id, onOpen, onClose, onReverse }: { id: string; onOpen: (id: string) => void; onClose: () => void; onReverse: (e: Entry) => void }) {
  const { data: e, error, reload } = useApi<Entry>(`/books/entries/${id}`);
  return (
    <Modal wide title={e ? `${e.ref}, ${fmtDay(e.date)}` : "Entry"} onClose={onClose}>
      {error && !e ? <ErrorState message={error} onRetry={reload} /> : !e ? <Loading /> : (
        <div className="space-y-3">
          <p><span className="font-medium">{e.memo}</span> <span className="text-sm text-signal">({SOURCE_LABEL[e.source]})</span> {e.reversedBy && <Status tone="warn">Reversed</Status>}</p>
          <EntryDetail e={e} onOpen={onOpen} onReverse={onReverse} />
        </div>
      )}
    </Modal>
  );
}

function ReverseModal({ entry: e, info, onClose, onDone }: { entry: Entry; info: Info; onClose: () => void; onDone: () => void }) {
  const s = useSubmit(onDone);
  const [reason, setReason] = useState("");
  const closed = !!info.closedThrough && e.date.slice(0, 7) <= info.closedThrough;
  return (
    <Modal title={`Reverse ${e.ref}`} onClose={onClose}>
      <FormShell action="Reverse entry" busy={s.busy} error={s.error} onCancel={onClose} onSubmit={() => s.submit(`/books/entries/${e.id}/reverse`, { id: s.id, reason: reason.trim() })}>
        <p className="text-sm text-signal">
          {fmtDay(e.date)}, {e.memo}, TZS {num(debits(e))}. This posts the opposite entry and undoes what it recorded ({SOURCE_LABEL[e.source].toLowerCase()}).
          {closed ? ` That month is closed, so the reversal is dated today (${fmtDay(info.today)}), or refused if it belongs to a register.` : ` It is dated ${fmtDay(e.date)}.`}
        </p>
        <Field label="Why?">{(id) => <Input id={id} required maxLength={200} pattern=".*\S.*" value={reason} onChange={(x) => setReason(x.target.value)} />}</Field>
      </FormShell>
    </Modal>
  );
}

// ---------- one account ----------
function AccountTab({ info, nonce, code, from: f, to: t, set, onOpen }: { info: Info; nonce: number; code: string; from: string; to: string; set: (p: Record<string, string>) => void; onOpen: (id: string) => void }) {
  const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const month = `${info.today.slice(0, 7)}-01`;
  const to = ok(t) ? t : info.today, from = ok(f) ? f : month < info.from ? info.from : month;
  const known = info.accounts.find((a) => a.code === code);
  const { data, error, loading, reload } = useApi<AccountLedger>(known && from <= to ? `/books/ledger/${code}?from=${from}&to=${to}` : null);
  useEffect(() => { if (nonce) reload(); }, [nonce, reload]);
  const l = known && data?.account.code === code ? data : undefined;
  const sum = (sign: 1 | -1) => l?.lines.reduce((n, x) => n + Math.max(sign * x.amount, 0), 0) ?? 0;

  const csv = () => l && downloadCsv(`account-${code}-${l.from}_${l.to}.csv`, [
    [`${l.account.code} ${l.account.name}`, `${l.from} to ${l.to}`, "Amounts in TZS"],
    ["Date", "Ref", "What", "From", "Debit", "Credit", "Balance"],
    [l.from, "", "Balance at the start", "", "", "", natural(l.account, l.opening)],
    ...l.lines.map((x) => [x.date, x.ref, x.note ? `${x.memo} (${x.note})` : x.memo, SOURCE_LABEL[x.source], x.amount > 0 ? x.amount : "", x.amount < 0 ? -x.amount : "", natural(l.account, x.balance)]),
    [l.to, "", "Balance at the end", "", sum(1), sum(-1), natural(l.account, l.closing)],
  ]);

  return (
    <>
      <div className="grid grid-cols-2 items-end gap-3 lg:grid-cols-[2fr_1fr_1fr_auto]">
        <div className="col-span-2 lg:col-span-1"><Field label="Account">{(id) => <AccountSelect id={id} accounts={info.accounts} value={known ? code : ""} onChange={(c) => set({ code: c, tab: "account" })} />}</Field></div>
        <DateField label="From" value={from} max={to} onChange={(v) => v && set({ from: v, tab: "account" })} />
        <DateField label="To" value={to} min={from} max={info.today} onChange={(v) => v && set({ to: v, tab: "account" })} />
        <Button disabled={!l} onClick={csv}>Export CSV</Button>
      </div>
      {!known ? <Empty>{code ? `There is no account ${code}.` : "Choose an account to see everything posted to it."}</Empty>
        : from > to ? <Notice>The start date is after the end date.</Notice>
        : error && !l ? <ErrorState message={error} onRetry={reload} /> : !l ? <Loading /> : (
          <div aria-busy={loading} className={cx("transition-opacity", loading && "opacity-60")}>
            {l.truncated && <div className="mb-4"><Notice>Only the newest 5,000 lines are listed. Choose shorter dates to see the rest; the balance at the start is the one before these lines.</Notice></div>}
            <Card>
              <Head title={`${l.account.code} ${l.account.name}`} sub={`${LINE_LABEL[l.account.line]}. Amounts in TZS. The balance is shown as in the statements; brackets mean it runs the other way.`} />
              <Table caption={`Ledger of ${l.account.name}`} head={<><Th wide>Date</Th><Th>Ref</Th><Th>What</Th><Th right wide>Debit</Th><Th right wide>Credit</Th><Th right>Balance</Th></>}>
                <tr><Td wide className="whitespace-nowrap">{fmtDay(l.from)}</Td><Td /><Td><span className="font-semibold">Balance at the start</span><Sub narrow>{fmtDay(l.from)}</Sub></Td><Td wide /><Td wide /><Td right strong>{num(natural(l.account, l.opening))}</Td></tr>
                {l.lines.map((x, i) => (
                  <tr key={i}>
                    <Td wide className="whitespace-nowrap">{fmtDay(x.date)}</Td>
                    <td className="w-px py-0.5"><Button variant="ghost" small className="tnum whitespace-nowrap max-lg:-ml-3" onClick={() => onOpen(x.entryId)}>{x.ref}</Button></td>
                    <Td className="lg:min-w-48">{x.memo}{x.note && <Sub>{x.note}</Sub>}<Sub narrow>{fmtDay(x.date)}, {x.amount < 0 ? `credit ${cr(x.amount)}` : `debit ${dr(x.amount)}`}</Sub></Td>
                    <Td right wide>{dr(x.amount)}</Td><Td right wide>{cr(x.amount)}</Td><Td right>{num(natural(l.account, x.balance))}</Td>
                  </tr>
                ))}
                {l.lines.length === 0 && <tr><Td wide /><Td /><Td className="text-signal">Nothing posted between these dates.</Td><Td wide /><Td wide /><Td /></tr>}
                <tr className="bg-raised"><Td wide /><Td /><Td><span className="font-semibold">Movement</span><Sub narrow>Debit {num(sum(1))}, credit {num(sum(-1))}</Sub></Td><Td right strong wide>{num(sum(1))}</Td><Td right strong wide>{num(sum(-1))}</Td><Td right strong>{num(natural(l.account, l.closing - l.opening))}</Td></tr>
                <tr className="bg-raised"><Td wide className="whitespace-nowrap">{fmtDay(l.to)}</Td><Td /><Td><span className="font-semibold">Balance at the end</span><Sub narrow>{fmtDay(l.to)}</Sub></Td><Td wide /><Td wide /><Td right strong>{num(natural(l.account, l.closing))}</Td></tr>
              </Table>
            </Card>
          </div>
        )}
    </>
  );
}

// ---------- manual entry ----------
interface Draft { key: number; code: string; debit: string; credit: string }
const blank = (key: number): Draft => ({ key, code: "", debit: "", credit: "" });
function NewEntry({ info, onDone }: { info: Info; onDone: (memo: string) => void }) {
  const [date, setDate] = useState(info.today);
  const [memo, setMemo] = useState("");
  const [next, setNext] = useState(3);
  const [lines, setLines] = useState<Draft[]>([blank(1), blank(2)]);
  const s = useSubmit(() => { onDone(memo.trim()); setMemo(""); setLines([blank(next), blank(next + 1)]); setNext(next + 2); });
  const put = (key: number, patch: Partial<Draft>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const accounts = info.accounts.filter((a) => a.active);
  const amount = (l: Draft) => (parseMoney(l.debit) ?? 0) - (parseMoney(l.credit) ?? 0);
  const used = lines.filter((l) => l.code || amount(l) !== 0);
  const debit = lines.reduce((t, l) => t + (parseMoney(l.debit) ?? 0), 0), credit = lines.reduce((t, l) => t + (parseMoney(l.credit) ?? 0), 0);
  const off = debit - credit;
  const ready = used.length >= 2 && used.every((l) => l.code && amount(l) !== 0) && off === 0;
  const min = info.closedThrough ? new Date(Date.UTC(Number(info.closedThrough.slice(0, 4)), Number(info.closedThrough.slice(5, 7)), 1)).toISOString().slice(0, 10) : info.from;

  return (
    <Card className="max-w-3xl">
      <p className="mb-4 text-sm text-signal">For corrections and things the other pages do not cover. Money, bills, pay, stock and equipment have their own pages, which also keep their lists in step.</p>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready) s.submit("/books/entries", { id: s.id, date, memo: memo.trim(), lines: used.map((l) => ({ code: l.code, amount: amount(l) })) }); }}>
        {s.error && <Notice tone="crit">{s.error}</Notice>}
        <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
          <DateField value={date} min={min > info.from ? min : info.from} max={info.today} onChange={setDate} />
          <Field label="What is it for?">{(id) => <Input id={id} required maxLength={200} pattern=".*\S.*" value={memo} onChange={(e) => setMemo(e.target.value)} />}</Field>
        </div>
        <fieldset>
          <legend className="sr-only">Lines</legend>
          <ul className="space-y-3">
            {lines.map((l, i) => (
              <li key={l.key} className="grid grid-cols-[1fr_1fr_auto] gap-2 sm:grid-cols-[2fr_1fr_1fr_auto]">
                <div className="col-span-3 sm:col-span-1"><AccountSelect accounts={accounts} label={`Line ${i + 1} account`} value={l.code} onChange={(code) => put(l.key, { code })} /></div>
                <MoneyInput aria-label={`Line ${i + 1} debit`} placeholder="Debit" className="text-right" value={l.debit} onChange={(v) => put(l.key, { debit: v, ...(v ? { credit: "" } : {}) })} />
                <MoneyInput aria-label={`Line ${i + 1} credit`} placeholder="Credit" className="text-right" value={l.credit} onChange={(v) => put(l.key, { credit: v, ...(v ? { debit: "" } : {}) })} />
                <Button variant="ghost" aria-label={`Remove line ${i + 1}`} disabled={lines.length <= 2} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>✕</Button>
              </li>
            ))}
          </ul>
        </fieldset>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button disabled={lines.length >= 60} onClick={() => { setLines((ls) => [...ls, blank(next)]); setNext(next + 1); }}>Add line</Button>
          <p role="status" className={cx("tnum text-sm font-medium", off === 0 && debit > 0 ? "text-teal-hi" : off === 0 ? "text-signal" : "text-warn")}>
            {off !== 0 ? `Out by ${num(Math.abs(off))}: ${off > 0 ? "credits" : "debits"} are short` : debit > 0 ? `Balanced at ${num(debit)}` : "Debits and credits must be equal"}
          </p>
        </div>
        <Button type="submit" variant="primary" busy={s.busy} disabled={!ready}>Post entry</Button>
      </form>
    </Card>
  );
}
