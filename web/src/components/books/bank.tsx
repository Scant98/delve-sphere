"use client";
import { useState } from "react";
import { api, errMsg } from "@/lib/client";
import { LINES, type BooksInfo, type MoneyView } from "@/lib/books";
import { chunkLines, findHeader, guessMapping, parseCsv, toLines, type BankLine, type BankView as View, type ImportResult, type Mapping } from "@/lib/bank";
import { formatTzs } from "@/lib/money";
import { useApi } from "../use-api";
import { Badge, Button, Card, cx, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select } from "../ui";
import { BooksGate, fmtDay, FormShell, num, Stat, Table, Tabs, Td, Th, useSubmit } from "./bits";
import { CodeSelect, TextField, VatCheck } from "./stock-parts";

type Info = BooksInfo & { from: string };
/** Cash in the drawer has no statement. */
const hasStatement = (code: string) => code !== "1010" && code !== "1020";
const FILTERS = [["unmatched", "To tick"], ["matched", "Ticked"], ["ignored", "Ignored"], ["all", "All"]] as const;
type Filter = (typeof FILTERS)[number][0];
const inOut = (n: number) => `${formatTzs(Math.abs(n))} ${n > 0 ? "in" : "out"}`;

export function BankView() {
  return <BooksGate>{(info) => <Bank info={info} />}</BooksGate>;
}

type Dialog = { kind: "import" } | { kind: "tick" | "record"; line: BankLine };
function Bank({ info }: { info: Info }) {
  const [account, setAccount] = useState<string | null>(null);
  const { data, error, reload } = useApi<View>(`/books/bank${account ? `?account=${account}` : ""}`);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [filter, setFilter] = useState<Filter | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const name = data.accounts.find((a) => a.code === data.account)?.name ?? data.account;
  const choices = data.accounts.filter((a) => hasStatement(a.code) || a.code === data.account);
  const shown = filter ?? (data.counts.unmatched ? "unmatched" : "all");
  const lines = data.lines.filter((l) => shown === "all" || l.status === shown);
  const open = (d: Dialog) => { setSaved(null); setFailed(null); setDialog(d); };
  const done = (msg: string) => { setDialog(null); setSaved(msg); reload(); };
  async function act(l: BankLine, action: "unmatch" | "ignore" | "restore") {
    setBusy(l.id); setSaved(null); setFailed(null);
    try { await api(`/books/bank/lines/${l.id}`, { method: "POST", body: { action } }); reload(); }
    catch (e) { setFailed(errMsg(e)); }
    setBusy(null);
  }
  const total = data.counts.unmatched + data.counts.matched + data.counts.ignored;

  return (
    <>
      <PageHeader title="Bank statement" sub="Tick the statement off against what the books say came in and went out"
        actions={<Button variant="primary" onClick={() => open({ kind: "import" })}>Import statement</Button>} />
      <div className="space-y-4">
        <div className="max-w-sm">
          <Field label="Account">{(id) => (
            <Select id={id} value={data.account} onChange={(e) => { setAccount(e.target.value); setFilter(null); setSaved(null); }}>
              {choices.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
            </Select>
          )}</Field>
        </div>
        {saved && <Notice tone="teal">{saved}</Notice>}
        {failed && <Notice tone="crit">{failed}</Notice>}

        {total === 0 ? (
          <Empty>No statement for {name} yet. Download it from the bank or mobile money website as a CSV file, then press Import statement.</Empty>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Still to tick" value={String(data.counts.unmatched)} tone={data.counts.unmatched ? "warn" : undefined} />
              <Stat label="The imported lines add up to" value={formatTzs(data.statementBalance)} />
              <Stat label={`The books say ${name} holds`} value={formatTzs(data.ledgerBalance)} />
            </div>
            <p className="text-sm text-signal">
              {data.counts.unmatched === 0 ? "Every line on the statement is ticked or ignored. " : `${data.counts.unmatched} line${data.counts.unmatched === 1 ? "" : "s"} on the statement ${data.counts.unmatched === 1 ? "is" : "are"} not in the books yet: tick each against what was recorded, or record it now. `}
              {data.unmatchedLedger.length > 0 && `${data.unmatchedLedger.length} thing${data.unmatchedLedger.length === 1 ? "" : "s"} recorded in the books over the same days ${data.unmatchedLedger.length === 1 ? "is" : "are"} not on the statement. `}
              The two totals agree only when the statement goes back to the day the books started.
            </p>

            <section aria-label="Statement lines">
              <Tabs tabs={FILTERS} value={shown} onChange={setFilter} />
              {lines.length === 0 ? <Empty>Nothing here.</Empty> : (
                <Card>
                  <Table caption="Statement lines" head={<><Th>Date</Th><Th>On the statement</Th><Th right>In (out), TZS</Th><Th><span className="sr-only">Actions</span></Th></>}>
                    {lines.map((l) => (
                      <tr key={l.id} className={l.status === "ignored" ? "text-signal" : undefined}>
                        <Td className="whitespace-nowrap">{fmtDay(l.date)}</Td>
                        <Td className="min-w-48">
                          <span className="font-medium">{l.description}</span>
                          <span className="block text-xs text-signal">
                            {l.match ? `Ticked against ${l.match.ref}, ${l.match.memo} (${fmtDay(l.match.date)})` : l.status === "ignored" ? "Ignored" : "Not ticked"}{l.ref ? ` · ${l.ref}` : ""}
                          </span>
                        </Td>
                        <Td right>{num(l.amount)}</Td>
                        <Td>
                          <div className="flex flex-wrap justify-end gap-1">
                            {l.status === "unmatched" && <>
                              <Button small onClick={() => open({ kind: "tick", line: l })}>Tick against…</Button>
                              <Button small onClick={() => open({ kind: "record", line: l })}>Record it</Button>
                              <Button small variant="ghost" busy={busy === l.id} onClick={() => act(l, "ignore")}>Ignore</Button>
                            </>}
                            {l.status === "matched" && <><Badge tone="teal">Ticked</Badge><Button small variant="ghost" busy={busy === l.id} aria-label={`Untick ${l.description}`} onClick={() => act(l, "unmatch")}>Untick</Button></>}
                            {l.status === "ignored" && <Button small variant="ghost" busy={busy === l.id} aria-label={`Bring back ${l.description}`} onClick={() => act(l, "restore")}>Bring back</Button>}
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </Table>
                </Card>
              )}
              {data.lines.length >= 1000 && <p className="mt-2 text-xs text-signal">Showing the newest 1,000 lines.</p>}
            </section>
          </>
        )}
      </div>

      {dialog?.kind === "import" && <ImportForm account={data.account} name={name} onDone={done} onClose={() => setDialog(null)} />}
      {dialog?.kind === "tick" && <TickForm line={dialog.line} view={data} onDone={() => done("Ticked.")} onClose={() => setDialog(null)} />}
      {dialog?.kind === "record" && <RecordForm line={dialog.line} info={info} name={name} onDone={() => done("Recorded and ticked.")} onClose={() => setDialog(null)} />}
    </>
  );
}

function TickForm({ line, view, onDone, onClose }: { line: BankLine; view: View; onDone: () => void; onClose: () => void }) {
  const f = useSubmit(onDone);
  const days = (d: string) => Math.abs(Date.parse(d) - Date.parse(line.date));
  const same = view.unmatchedLedger.filter((l) => l.amount === line.amount).sort((a, b) => days(a.date) - days(b.date));
  return (
    <Modal title="Tick against the books" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-signal">{fmtDay(line.date)} · {line.description} · {inOut(line.amount)}</p>
        {f.error && <Notice tone="crit">{f.error}</Notice>}
        {same.length === 0 ? (
          <Empty>Nothing in the books for {inOut(line.amount)} that is not ticked already. If it was never recorded, close this and press Record it.</Empty>
        ) : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {same.map((l) => (
              <li key={`${l.entryId}:${l.n}`} className="flex items-center justify-between gap-3 p-3">
                <span className="min-w-0 text-sm"><span className="block truncate font-medium">{l.memo}</span><span className="text-xs text-signal">{fmtDay(l.date)} · {l.ref}</span></span>
                <Button small variant="primary" busy={f.busy} onClick={() => f.submit(`/books/bank/lines/${line.id}`, { action: "match", entryId: l.entryId, n: l.n })}>Tick</Button>
              </li>
            ))}
          </ul>
        )}
        <Button onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  );
}

function RecordForm({ line, info, name, onDone, onClose }: { line: BankLine; info: Info; name: string; onDone: () => void; onClose: () => void }) {
  const out = line.amount < 0;
  const f = useSubmit(onDone);
  const { data, error, reload } = useApi<MoneyView>("/books/money");
  const [code, setCode] = useState("");
  const [memo, setMemo] = useState(line.description);
  const [vat, setVat] = useState(false);
  const codes = (out ? data?.outCodes : data?.inCodes) ?? [];
  const type = LINES[codes.find((c) => c.code === code)?.line ?? "CASH"];
  const canVat = info.vatRatePercent > 0 && (type === "EXPENSE" || type === "INCOME");
  const closed = !!info.closedThrough && line.date.slice(0, 7) <= info.closedThrough;
  return (
    <Modal title={out ? "Record money out" : "Record money in"} onClose={onClose} sticky>
      <FormShell busy={f.busy} error={f.error} action="Record and tick" onCancel={onClose}
        onSubmit={() => f.submit(`/books/bank/lines/${line.id}`, { action: "post", entryId: f.id, code, memo: memo.trim(), ...(canVat && vat ? { vat: true } : {}) })}>
        <p className="text-sm text-signal">{inOut(line.amount)} {out ? "from" : "into"} {name} on {fmtDay(line.date)}, as the statement shows.</p>
        {closed && <Notice>{line.date.slice(0, 7)} is closed, so this cannot be recorded. Reopen the month first, or tick it against something already recorded.</Notice>}
        {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Loading /> :
          <CodeSelect label={out ? "What it was for" : "What it was"} codes={codes} value={code} onChange={setCode} />}
        <TextField label="Describe it" required value={memo} onChange={setMemo} />
        {canVat && <VatCheck rate={info.vatRatePercent} amount={Math.abs(line.amount)} checked={vat} onChange={setVat} label={out ? undefined : "This includes VAT we charged"} />}
      </FormShell>
    </Modal>
  );
}

const FIELDS: [keyof Mapping, string][] = [["date", "Date"], ["description", "Description"], ["amount", "Amount (+ in, − out)"], ["moneyIn", "Money in"], ["moneyOut", "Money out"], ["ref", "Reference"]];
function ImportForm({ account, name, onDone, onClose }: { account: string; name: string; onDone: (msg: string) => void; onClose: () => void }) {
  const [rows, setRows] = useState<string[][] | null>(null);
  const [header, setHeader] = useState(0);
  const [map, setMap] = useState<Mapping | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    setError(null); setRows(null); setMap(null);
    if (!file) return;
    if (file.size > 5_000_000) return setError("That file is too big for a statement. Export a shorter period.");
    const r = parseCsv(await file.text());
    if (r.length < 2) return setError("Nothing to read in that file. Choose a CSV file exported from the bank.");
    const h = findHeader(r);
    setRows(r); setHeader(h); setMap(guessMapping(r[h]));
  }
  const cols = rows?.[header] ?? [];
  const ready = !!map && map.date >= 0 && (map.amount >= 0 || map.moneyIn >= 0 || map.moneyOut >= 0);
  const parsed = rows && map && ready ? toLines(rows, header, map) : null;

  async function save() {
    if (!parsed?.lines.length) return;
    setBusy(true); setError(null);
    const sum: ImportResult = { added: 0, skipped: 0, matched: 0 };
    try {
      for (const chunk of chunkLines(parsed.lines)) {
        const r = await api<ImportResult>("/books/bank/import", { method: "POST", body: { account, lines: chunk } });
        sum.added += r.added; sum.skipped += r.skipped; sum.matched += r.matched;
      }
      onDone(`${sum.added} line${sum.added === 1 ? "" : "s"} added${sum.skipped ? `, ${sum.skipped} already there` : ""}. ${sum.matched} ticked by themselves against the books.`);
    } catch (e) {
      // Lines already sent are kept; importing the same file again skips them.
      setError(`${errMsg(e)} Import the same file again: lines already added are skipped.`);
    }
    setBusy(false);
  }

  return (
    <Modal title="Import statement" onClose={onClose} wide sticky>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p className="text-sm text-signal">Into {name}. Export the statement from the bank or mobile money website as a CSV file. Importing the same days twice is safe: lines already there are skipped.</p>
        {error && <Notice tone="crit">{error}</Notice>}
        <Field label="Statement file (CSV)">{(id) => <Input id={id} type="file" accept=".csv,text/csv" className="py-2" onChange={(e) => void pick(e.target.files?.[0])} />}</Field>

        {rows && map && <>
          <div>
            <h3 className="mb-2 text-sm font-medium">The first rows of the file</h3>
            <Table caption="First rows of the file" head={cols.map((c, i) => <Th key={i}>{c || `Column ${i + 1}`}</Th>)}>
              {rows.slice(header + 1, header + 4).map((r, i) => <tr key={i}>{cols.map((_, j) => <Td key={j} className="whitespace-nowrap">{r[j]}</Td>)}</tr>)}
            </Table>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map(([k, label]) => (
              <Field key={k} label={label} hint={k === "amount" ? "Or use Money in and Money out when the file has two columns" : undefined}>{(id, d) => (
                <Select id={id} aria-describedby={d} value={map[k]} onChange={(e) => setMap({ ...map, [k]: Number(e.target.value) })}>
                  <option value={-1}>Not in the file</option>
                  {cols.map((c, i) => <option key={i} value={i}>{c || `Column ${i + 1}`}</option>)}
                </Select>
              )}</Field>
            ))}
          </div>
          {!ready ? <Notice>Choose the date column, and either the amount or the money in and money out columns.</Notice> : parsed && (
            <div aria-live="polite" className="space-y-2 rounded-xl border border-line bg-raised p-3 text-sm">
              <p className={cx("font-semibold", parsed.lines.length === 0 && "text-warn")}>{parsed.lines.length} line{parsed.lines.length === 1 ? "" : "s"} read{parsed.errors.length ? `, ${parsed.errors.length} could not be read` : ""}.</p>
              {parsed.errors.length > 0 && <ul className="space-y-0.5 text-xs text-signal">
                {parsed.errors.slice(0, 8).map((e) => <li key={e.row}>Row {e.row}: {e.reason}</li>)}
                {parsed.errors.length > 8 && <li>and {parsed.errors.length - 8} more</li>}
              </ul>}
              {parsed.errors.length > 0 && <p className="text-xs text-signal">Rows that are not transactions, like opening and closing balances, are fine to leave out.</p>}
            </div>
          )}
        </>}
        <div className="flex gap-2">
          <Button type="submit" variant="primary" busy={busy} disabled={!parsed?.lines.length}>{parsed?.lines.length ? `Import ${parsed.lines.length} lines` : "Import"}</Button>
          <Button onClick={onClose}>Cancel</Button>
        </div>
      </form>
    </Modal>
  );
}
