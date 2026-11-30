"use client";
import Link from "next/link";
import { useState } from "react";
import { LINE_LABEL, LINES, type Account, type BooksInfo, type Line } from "@/lib/books";
import { Badge, Button, Card, Field, Input, Modal, Select, Toggle } from "../ui";
import { FormShell, num, Table, Td, Th, useSubmit } from "./bits";

const ALL = Object.keys(LINES) as Line[];
/** Lines an owner may add to; the rest are kept by the system. */
const OWN_LINES = ALL.filter((l) => !["NON_CURRENT_ASSETS", "EQUITY_RETAINED", "INVENTORY", "TAX", "DEPRECIATION"].includes(l));
/** The next free code after the line's last account, e.g. 6195 -> 6200. */
function nextCode(accounts: Account[], line: Line) {
  const taken = new Set(accounts.map((a) => a.code));
  let c = Number(accounts.filter((a) => a.line === line).at(-1)?.code ?? "1000");
  do c += 5; while (taken.has(String(c)));
  return String(c);
}

export function Chart({ info, reload }: { info: BooksInfo; reload: () => void }) {
  const [edit, setEdit] = useState<Account | null>(null);
  const [adding, setAdding] = useState(false);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-signal">Where every figure is kept, in the order of the statements. Balances in TZS, from the start of the books to today.</p>
        <Button variant="primary" onClick={() => setAdding(true)}>Add account</Button>
      </div>
      <div className="space-y-6">
        {ALL.map((line) => {
          const list = info.accounts.filter((a) => a.line === line);
          return list.length > 0 && (
            <section key={line} aria-labelledby={`line-${line}`}>
              <div className="mb-2 flex items-baseline justify-between gap-3 px-3">
                <h2 id={`line-${line}`} className="font-semibold">{LINE_LABEL[line]}</h2>
                <p className="tnum text-sm font-semibold">{num(list.reduce((t, a) => t + a.balance, 0))}</p>
              </div>
              <Card className="p-0">
                <Table caption={LINE_LABEL[line]} head={<><Th>Code</Th><Th>Account</Th><Th right>Balance</Th><Th><span className="sr-only">Change</span></Th></>}>
                  {list.map((a) => (
                    <tr key={a.code}>
                      <Td className="tnum w-16 text-signal">{a.code}</Td>
                      <Td className="min-w-40"><Link href={`/journal?code=${a.code}&from=${info.from}&to=${info.today}`} className="inline-block py-0.5 hover:text-teal-hi hover:underline">{a.name}</Link> {!a.active && <Badge>Retired</Badge>}</Td>
                      <Td right>{num(a.balance)}</Td>
                      <td className="w-20 p-1 text-right"><Button small variant="ghost" aria-label={`Change ${a.name}`} onClick={() => setEdit(a)}>Change</Button></td>
                    </tr>
                  ))}
                </Table>
              </Card>
            </section>
          );
        })}
      </div>
      {edit && <EditAccount key={edit.code} a={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload(); }} />}
      {adding && <AddAccount accounts={info.accounts} onClose={() => setAdding(false)} onDone={() => { setAdding(false); reload(); }} />}
    </>
  );
}

function EditAccount({ a, onClose, onDone }: { a: Account; onClose: () => void; onDone: () => void }) {
  const s = useSubmit(onDone);
  const [name, setName] = useState(a.name);
  const [active, setActive] = useState(a.active);
  return (
    <Modal title={`${a.code} ${a.name}`} onClose={onClose}>
      <FormShell action="Save" busy={s.busy} error={s.error} onCancel={onClose} onSubmit={() => s.submit(`/books/accounts/${a.code}`, { name: name.trim(), ...(a.system ? {} : { active }) }, "PUT")}>
        <Field label="Name">{(id) => <Input id={id} required maxLength={80} pattern=".*\S.*" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        {a.system ? <p className="text-sm text-signal">The system posts to this account, so it can be renamed but not retired.</p> : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm">In use<span className="block text-xs text-signal">A retired account keeps its history but takes no new entries.</span></p>
            <Toggle checked={active} onChange={setActive} label="In use" />
          </div>
        )}
      </FormShell>
    </Modal>
  );
}

function AddAccount({ accounts, onClose, onDone }: { accounts: Account[]; onClose: () => void; onDone: () => void }) {
  const s = useSubmit(onDone);
  const [line, setLine] = useState<Line>("ADMIN_EXPENSES");
  const [code, setCode] = useState(() => nextCode(accounts, "ADMIN_EXPENSES"));
  const [name, setName] = useState("");
  const digits = [...new Set(accounts.filter((a) => LINES[a.line] === LINES[line]).map((a) => a.code[0]))].sort();
  // Saving an existing code would rename that account, so it is refused here.
  const clash = accounts.find((a) => a.code === code);
  const error = clash ? `${code} is already ${clash.name}` : code.length === 4 && !digits.includes(code[0]) ? `Use a code starting with ${digits.join(" or ")}` : undefined;
  return (
    <Modal title="Add account" onClose={onClose}>
      <FormShell action="Add account" busy={s.busy} error={s.error} onCancel={onClose} onSubmit={() => { if (!error) s.submit(`/books/accounts/${code}`, { name: name.trim(), line }, "PUT"); }}>
        <Field label="Where it belongs">{(id) => <Select id={id} value={line} onChange={(e) => { const l = e.target.value as Line; setLine(l); setCode(nextCode(accounts, l)); }}>{OWN_LINES.map((l) => <option key={l} value={l}>{LINE_LABEL[l]}</option>)}</Select>}</Field>
        <Field label="Name">{(id) => <Input id={id} required maxLength={80} pattern=".*\S.*" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <Field label="Code" error={error} hint="Four digits. The next free one is filled in.">{(id, d) => <Input id={id} aria-describedby={d} required inputMode="numeric" pattern="\d{4}" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />}</Field>
      </FormShell>
    </Modal>
  );
}
