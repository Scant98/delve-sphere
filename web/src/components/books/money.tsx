"use client";
import { useState } from "react";
import { LINES, type AccountLedger, type BooksInfo, type Entry, type Line, type MoneyCount, type MoneyView as View } from "@/lib/books";
import { formatTzs } from "@/lib/money";
import { useApi } from "../use-api";
import { Badge, Button, Card, cx, Empty, ErrorState, Loading, Modal, Notice, PageHeader } from "../ui";
import { BooksGate, DateField, fmtDay, FormShell, num, parseMoney, Stat, Table, Td, Th, useSubmit } from "./bits";
import { AccountSelect, Check, CodeSelect, firstOpenDay, GoodsLines, MoneyField, parseGoods, TextField, UndoDialog, VatCheck, type GoodsRow } from "./stock-parts";

type Info = BooksInfo & { from: string };
const REFUNDS = "4090";
const COMES_IN: Line[] = ["REVENUE", "OTHER_INCOME", "EQUITY_CAPITAL", "NON_CURRENT_LIABILITIES", "CURRENT_LIABILITIES", "RECEIVABLES", "CURRENT_ASSETS"];
const inDrawer = (code: string) => code === "1010" || code === "1020";
const onPhone = (code: string) => code.startsWith("103");
/** Counts say what was found against what the books expected. */
const countWords = (c: MoneyCount) => (c.difference === 0 ? "matched" : `${formatTzs(Math.abs(c.difference))} ${c.difference < 0 ? "short" : "over"}`);

export function MoneyView() {
  return <BooksGate>{(info, reload) => <Money info={info} reloadInfo={reload} />}</BooksGate>;
}

type Dialog = { kind: "out" | "in" | "transfer" } | { kind: "count"; account: string } | { kind: "undo"; entry: Entry };
function Money({ info, reloadInfo }: { info: Info; reloadInfo: () => void }) {
  const { data, error, reload } = useApi<View>("/books/money");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const open = (d: Dialog) => { setSaved(null); setDialog(d); };
  const close = () => setDialog(null);
  const done = (msg: string) => () => { setDialog(null); setSaved(msg); reload(); reloadInfo(); };
  const quiet = (a: View["accounts"][number]) => a.balance === 0 && (!a.active || (onPhone(a.code) && !a.lastCount));
  const shown = data.accounts.filter((a) => showAll || !quiet(a)), hidden = data.accounts.filter(quiet).length;
  const below = data.accounts.filter((a) => a.balance < 0);
  const first = data.accounts.find((a) => a.active && a.code === "1010")?.code ?? data.accounts.find((a) => a.active)?.code ?? "";
  const closed = (d: string) => !!info.closedThrough && d.slice(0, 7) <= info.closedThrough;

  return (
    <>
      <PageHeader title="Money" sub="What is in the till, the bank and on the phones" actions={<>
        <Button variant="primary" onClick={() => open({ kind: "out" })}>Money out</Button>
        <Button onClick={() => open({ kind: "in" })}>Money in</Button>
        <Button onClick={() => open({ kind: "transfer" })}>Move money</Button>
        <Button onClick={() => open({ kind: "count", account: first })}>Count or check</Button>
      </>} />
      <div className="space-y-4">
        {saved && <Notice tone="teal">{saved}</Notice>}
        {below.length > 0 && <Notice>{below.map((a) => a.name).join(", ")}: the books say more went out than came in. Record the money that is missing, or check the balance.</Notice>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Stat label="All accounts together" value={formatTzs(data.accounts.reduce((t, a) => t + a.balance, 0))} />
          {shown.map((a) => (
            <Card key={a.code}>
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-sm text-signal">{a.name}</h2>
                {!a.active ? <Badge>Retired</Badge> : a.balance < 0 && <Badge tone="crit">Below zero</Badge>}
              </div>
              <p className={cx("tnum mt-1 text-xl font-semibold", a.balance < 0 && "text-crit")}>{formatTzs(a.balance)}</p>
              <div className="mt-2 flex items-end justify-between gap-2">
                <p className={cx("text-xs", a.lastCount?.difference ? "text-warn" : "text-signal")}>{a.lastCount ? `${inDrawer(a.code) ? "Counted" : "Checked"} ${fmtDay(a.lastCount.date)}: ${countWords(a.lastCount)}` : inDrawer(a.code) ? "Never counted" : "Never checked"}</p>
                {a.active && <Button small onClick={() => open({ kind: "count", account: a.code })} aria-label={`${inDrawer(a.code) ? "Count" : "Check"} ${a.name}`}>{inDrawer(a.code) ? "Count" : "Check"}</Button>}
              </div>
            </Card>
          ))}
        </div>
        {hidden > 0 && <Button small variant="ghost" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? "Hide unused accounts" : `Show all (${hidden} unused)`}</Button>}

        <section aria-labelledby="recent">
          <h2 id="recent" className="mb-1 text-lg font-semibold">Recent</h2>
          <p className="mb-3 text-sm text-signal">The last 50 recorded here. Takings from the till come in by themselves; everything else is in the Journal.</p>
          {data.recent.length === 0 ? <Empty>Nothing yet. Record what you paid with Money out.</Empty> : (
            <Card>
              <Table caption="Recent money in, out and moved" head={<><Th>Date</Th><Th>What</Th><Th right>In (out), TZS</Th><Th><span className="sr-only">Undo</span></Th></>}>
                {data.recent.map((e) => <RecentRow key={e.id} e={e} money={data.accounts} locked={closed(e.date) && e.source === "count"} onUndo={() => open({ kind: "undo", entry: e })} />)}
              </Table>
            </Card>
          )}
        </section>
      </div>

      {(dialog?.kind === "out" || dialog?.kind === "in") && <OutInForm kind={dialog.kind} info={info} view={data} account={first} onDone={done(dialog.kind === "out" ? "Money out saved." : "Money in saved.")} onClose={close} />}
      {dialog?.kind === "transfer" && <TransferForm info={info} view={data} from={first} onDone={done("Move saved.")} onClose={close} />}
      {dialog?.kind === "count" && <CountForm info={info} view={data} account={dialog.account} onDone={done("Count saved.")} onClose={close} />}
      {dialog?.kind === "undo" && <UndoDialog entryId={dialog.entry.id} what={`${dialog.entry.memo} (${fmtDay(dialog.entry.date)})`} note={closed(dialog.entry.date) ? "That month is closed, so it is undone with today's date." : undefined} onDone={done("Undone.")} onClose={close} />}
    </>
  );
}

function RecentRow({ e, money, locked, onUndo }: { e: Entry; money: View["accounts"]; locked: boolean; onUndo: () => void }) {
  const isMoney = (code: string) => money.some((a) => a.code === code);
  const other = [...new Set(e.lines.filter((l) => !isMoney(l.code)).map((l) => l.name))].join(", ");
  return (
    <tr className={e.reversedBy ? "text-signal" : undefined}>
      <Td className="whitespace-nowrap">{fmtDay(e.date)}</Td>
      <Td className="min-w-48"><span className={cx("font-medium", e.reversedBy && "line-through")}>{e.memo}</span><span className="block text-xs text-signal">{[e.source === "transfer" ? "Moved" : null, other || null, e.staffName, e.ref].filter(Boolean).join(" · ")}</span></Td>
      <Td right>{e.lines.filter((l) => isMoney(l.code)).map((l, i) => <span key={i} className="block"><span className="text-xs text-signal">{l.name}</span> {num(l.amount)}</span>)}</Td>
      <Td right>{e.reversedBy ? <Badge>Undone</Badge> : e.source === "reversal" ? null : locked ? <span className="text-xs text-signal">Month closed</span> : <Button small variant="ghost" aria-label={`Undo ${e.memo}`} onClick={onUndo}>Undo</Button>}</Td>
    </tr>
  );
}

/** Says, in plain words, what picking this does. */
function codeNote(kind: "out" | "in", c?: View["outCodes"][number]) {
  if (!c) return undefined;
  if (c.line === "EQUITY_DRAWINGS") return "The owner taking money out is not a cost: profit stays the same, the owner has less left in the business.";
  if (c.line === "EQUITY_CAPITAL") return "The owner putting money in is not income: profit stays the same.";
  if (LINES[c.line] === "LIABILITY") return kind === "out" ? "Pays off something already owed, so it is not a new cost." : "Money that has to be paid back or passed on, so it is not income.";
  if (c.line === "CURRENT_ASSETS" || c.line === "RECEIVABLES") return kind === "out" ? "Money you will get back or use up later, so it is not a cost yet." : "Getting back what was owed or paid ahead, so it is not income.";
  if (c.code === REFUNDS) return "Money given back to a customer. It comes off sales.";
  if (kind === "in" && LINES[c.line] === "EXPENSE") return "Money back on something you paid for. It comes off that cost.";
  return undefined;
}

function OutInForm({ kind, info, view, account: initial, onDone, onClose }: { kind: "out" | "in"; info: Info; view: View; account: string; onDone: () => void; onClose: () => void }) {
  const out = kind === "out", codes = out ? view.outCodes : view.inCodes;
  const f = useSubmit(onDone);
  const [code, setCode] = useState("");
  const [account, setAccount] = useState(initial);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(info.today);
  const [memo, setMemo] = useState("");
  const [vat, setVat] = useState(false);
  const [fee, setFee] = useState("");
  const [goods, setGoods] = useState<GoodsRow[]>([]);
  const picked = codes.find((c) => c.code === code), n = parseMoney(amount), feeN = parseMoney(fee) ?? 0;
  const type = picked && LINES[picked.line];
  const canVat = info.vatRatePercent > 0 && (type === "EXPENSE" || type === "INCOME");
  const canGoods = out && picked?.line === "COST_OF_SALES";

  function submit() {
    if (!n) return f.setError("Enter the amount");
    const stock = canGoods ? parseGoods(goods, n) : [];
    if (typeof stock === "string") return f.setError(stock);
    f.submit("/books/money", {
      id: f.id, kind, date, account, code, amount: n, memo: memo.trim(),
      ...(canVat && vat ? { vat: true } : {}), ...(out && feeN ? { fee: feeN } : {}), ...(stock.length ? { stock } : {}),
    });
  }
  return (
    <Modal title={out ? "Money out" : "Money in"} onClose={onClose} sticky>
      <FormShell onSubmit={submit} busy={f.busy} error={f.error} action={out ? "Save money out" : "Save money in"} onCancel={onClose}>
        {!out && <p className="text-sm text-signal">Sales come in from the till by themselves. Use this for anything else.</p>}
        <CodeSelect label={out ? "What it was for" : "What it was"} first={out ? undefined : COMES_IN} codes={codes} value={code} hint={codeNote(kind, picked)} onChange={(c) => { setCode(c); setVat(c === REFUNDS); }} />
        <MoneyField label={out ? "Amount paid (TZS)" : "Amount received (TZS)"} required value={amount} onChange={setAmount} />
        <AccountSelect label={out ? "Paid from" : "Came into"} accounts={view.accounts} value={account} onChange={setAccount} spend={out && n ? n + feeN : null} />
        <DateField value={date} onChange={setDate} min={firstOpenDay(info)} max={info.today} />
        <TextField label="Describe it" required value={memo} onChange={setMemo} hint={out ? "Something you will understand months from now, like “Gas, 2 cylinders”" : undefined} />
        {canVat && <VatCheck rate={info.vatRatePercent} amount={n} checked={vat} onChange={setVat} label={!out ? (type === "INCOME" ? "This includes VAT we charged" : "We claimed VAT back when we paid it") : code === REFUNDS ? "The sale had VAT on it" : undefined} />}
        {out && <MoneyField label="Transfer fee (TZS, optional)" value={fee} onChange={setFee} hint="What the bank or mobile money network charged on top" />}
        {canGoods && <GoodsLines rows={goods} onChange={setGoods} total={n} />}
      </FormShell>
    </Modal>
  );
}

function TransferForm({ info, view, from, onDone, onClose }: { info: Info; view: View; from: string; onDone: () => void; onClose: () => void }) {
  const f = useSubmit(onDone);
  const [account, setAccount] = useState(from);
  const [code, setCode] = useState("");
  const [amount, setAmount] = useState("");
  const [fee, setFee] = useState("");
  const [date, setDate] = useState(info.today);
  const [memo, setMemo] = useState("");
  const n = parseMoney(amount), feeN = parseMoney(fee) ?? 0;
  function submit() {
    if (!n) return f.setError("Enter the amount");
    f.submit("/books/money", { id: f.id, kind: "transfer", date, account, code, amount: n, memo: memo.trim(), ...(feeN ? { fee: feeN } : {}) });
  }
  return (
    <Modal title="Move money" onClose={onClose}>
      <FormShell onSubmit={submit} busy={f.busy} error={f.error} action="Save the move" onCancel={onClose}>
        <p className="text-sm text-signal">Between your own accounts: banking the till, or moving mobile money or card takings to the bank. Not a cost and not income.</p>
        <AccountSelect label="From" accounts={view.accounts} value={account} onChange={(c) => { setAccount(c); if (c === code) setCode(""); }} spend={n ? n + feeN : null} />
        <AccountSelect label="To" accounts={view.accounts.filter((a) => a.code !== account)} value={code} onChange={setCode} />
        <MoneyField label="Amount that arrived (TZS)" required value={amount} onChange={setAmount} />
        <MoneyField label="Fee (TZS, optional)" value={fee} onChange={setFee} hint="Taken from the first account, on top of the amount" />
        <DateField value={date} onChange={setDate} min={firstOpenDay(info)} max={info.today} />
        <TextField label="Describe it" required value={memo} onChange={setMemo} hint="For example: Banked Friday's cash, slip 1182" />
      </FormShell>
    </Modal>
  );
}

function CountForm({ info, view, account: initial, onDone, onClose }: { info: Info; view: View; account: string; onDone: () => void; onClose: () => void }) {
  const f = useSubmit(onDone);
  const [account, setAccount] = useState(initial);
  const [date, setDate] = useState(info.today);
  const [amount, setAmount] = useState("");
  const [overdrawn, setOverdrawn] = useState(false);
  const [note, setNote] = useState("");
  // What the books say was there at the end of that day; asked fresh because sales keep coming in.
  const { data, error, loading, reload } = useApi<AccountLedger>(account && date ? `/books/ledger/${account}?from=${date}&to=${date}` : null);
  const expected = data && !loading ? data.closing : null;
  const drawer = inDrawer(account), canOverdraw = !!account && !drawer && !onPhone(account);
  const typed = parseMoney(amount), counted = typed === null ? null : canOverdraw && overdrawn ? -typed : typed;
  // Counts go forward: an earlier day would upset the counts after it.
  const last = view.accounts.find((a) => a.code === account)?.lastCount, open = firstOpenDay(info);
  const min = last && last.date >= open ? last.date : open;
  const diff = counted === null || expected === null ? null : counted - expected;
  const target = drawer ? "6195" : "6300";
  const goesTo = info.accounts.find((a) => a.code === target)?.name ?? target;
  return (
    <Modal title={drawer ? "Count the cash" : "Check the balance"} onClose={onClose}>
      <FormShell busy={f.busy} error={f.error} action={drawer ? "Save the count" : "Save the check"} onCancel={onClose}
        onSubmit={() => { if (counted === null) return f.setError("Enter what you found"); f.submit("/books/counts", { id: f.id, account, date, counted, ...(note.trim() ? { note: note.trim() } : {}) }); }}>
        <AccountSelect label="Which account" accounts={view.accounts} value={account} onChange={setAccount} />
        <DateField label="At the end of" value={date} onChange={setDate} min={min} max={info.today} hint="Record everything paid in and out up to then first." />
        <MoneyField label={drawer ? "Counted in the drawer (TZS)" : onPhone(account) ? "Balance on the phone (TZS)" : "Balance on the statement (TZS)"} required value={amount} onChange={setAmount} />
        {canOverdraw && <Check checked={overdrawn} onChange={setOverdrawn} label="It is overdrawn (below zero)" />}
        {error ? <ErrorState message={error} onRetry={reload} /> : (
          <div aria-live="polite" className="space-y-1 rounded-xl border border-line bg-raised p-3 text-sm">
            <p className="flex justify-between gap-3"><span className="text-signal">The books say</span><span className="tnum">{expected === null ? "…" : formatTzs(expected)}</span></p>
            <p className="flex justify-between gap-3 font-semibold"><span>Difference</span><span className={cx("tnum", diff ? "text-warn" : "text-mist")}>{diff === null ? "–" : diff === 0 ? "None, it matches" : `${formatTzs(Math.abs(diff))} ${diff < 0 ? "short" : "over"}`}</span></p>
            {!!diff && <p className="text-xs text-signal">{diff < 0 ? "Recorded as a cost" : "Comes off costs"} under “{goesTo}”, and the books will then say {formatTzs(counted!)}. If it is a payment you forgot to record, cancel and record that instead.</p>}
          </div>
        )}
        <TextField label="Note (optional)" value={note} onChange={setNote} hint="Why it was short or over, if you know" />
      </FormShell>
    </Modal>
  );
}
