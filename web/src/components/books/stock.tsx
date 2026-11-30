"use client";
import { useState, type KeyboardEvent } from "react";
import type { BooksInfo, StockItem, StockMove, StockView as View } from "@/lib/books";
import { downloadCsv, uuid } from "@/lib/client";
import { formatTzs } from "@/lib/money";
import { useStore } from "../store";
import { useApi } from "../use-api";
import { Badge, Button, Card, cx, Empty, ErrorState, Field, Input, Loading, Modal, Notice, PageHeader, Select, Toggle } from "../ui";
import { BooksGate, DateField, fmtDay, fmtQty, FormShell, num, parseMoney, parseQty, Stat, Table, Tabs, Td, Th, useSubmit } from "./bits";
import { Check, DeleteDialog, firstOpenDay, MoneyField, QtyField, TextField } from "./stock-parts";

type Info = BooksInfo & { from: string };
type MoveKind = "receive" | "waste" | "use";
const KIND: Record<StockMove["kind"], string> = { receive: "Came in", waste: "Wasted", use: "Used", count: "Count", sold: "Sold" };
const qtyOf = (i: StockItem, q = i.onHand) => `${fmtQty(q)} ${i.unit}`;
const byName = (a: StockItem, b: StockItem) => a.name.localeCompare(b.name);

export function StockView() {
  return <BooksGate>{(info, reload) => <Stock info={info} reloadInfo={reload} />}</BooksGate>;
}

type Dialog = { kind: "item"; item?: StockItem } | { kind: "move"; move: MoveKind; itemId?: string } | { kind: "count" } | { kind: "delete"; move: StockMove } | { kind: "uncount"; count: View["counts"][number] };
const TABS = [["items", "Items"], ["moves", "In and out"], ["counts", "Counts"]] as const;

function Stock({ info, reloadInfo }: { info: Info; reloadInfo: () => void }) {
  const { products } = useStore();
  const { data, error, reload } = useApi<View>("/books/stock");
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("items");
  const [retired, setRetired] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  if (error && !data) return <ErrorState message={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const open = (d: Dialog) => { setSaved(null); setDialog(d); };
  const close = () => setDialog(null);
  const done = (msg: string) => () => { setDialog(null); setSaved(msg); reload(); reloadInfo(); };
  const active = data.items.filter((i) => i.active).sort(byName);
  const items = retired ? [...data.items].sort(byName) : active;
  const low = active.filter((i) => i.low).length;
  const productName = (id?: string) => products.find((p) => p.id === id)?.name;
  const unitOf = (id: string) => data.items.find((i) => i.id === id)?.unit ?? "";
  const exportCsv = () => downloadCsv(`stock-${info.today}.csv`, [
    ["Item", "Unit", "On hand", "Average cost (TZS)", "Value (TZS)", "Reorder at", "Menu product", "Each sale uses", "In use"],
    ...items.map((i) => [i.name, i.unit, i.onHand / 1000, i.cost, i.value, i.reorder === undefined ? "" : i.reorder / 1000, i.productId ? productName(i.productId) ?? "" : "", i.productId ? i.perSale / 1000 : "", i.active ? "yes" : "no"]),
  ]);

  return (
    <>
      <PageHeader title="Stock" sub="What is on the shelves, and what it is worth" actions={<>
        <Button variant="primary" disabled={!active.length} onClick={() => open({ kind: "count" })}>Count stock</Button>
        {(["receive", "waste", "use"] as const).map((m) => <Button key={m} disabled={!active.length} onClick={() => open({ kind: "move", move: m })}>{MOVE[m].button}</Button>)}
        <Button onClick={() => open({ kind: "item" })}>Add item</Button>
        <Button disabled={!items.length} onClick={exportCsv}>Export CSV</Button>
      </>} />
      <div className="space-y-4">
        {saved && <Notice tone="teal">{saved}</Notice>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="On the shelves now" value={formatTzs(data.value)} />
          <Stat label="Stock in the statements" value={formatTzs(data.ledger)} />
          <Stat label="Running low" value={low === 0 ? "None" : `${low} item${low === 1 ? "" : "s"}`} tone={low ? "warn" : undefined} />
        </div>
        <p className="text-sm text-signal">The figure in the statements is set at the last count. Between counts, goods you buy go straight to cost of sales; counting moves what is left back into stock. So the two differ until you count, and that is normal.</p>

        <div>
          <Tabs tabs={TABS} value={tab} onChange={setTab} />
          {tab === "items" ? (
            <>
              {data.items.some((i) => !i.active) && <Check checked={retired} onChange={setRetired} label="Show items no longer in use" />}
              {items.length === 0 ? <Empty>No stock items yet. Add what you keep on the shelves, then count it once to start.</Empty> : (
                <Card>
                  <Table caption="Stock items" head={<><Th>Item</Th><Th right>On hand</Th><Th right>Average cost</Th><Th right>Value, TZS</Th><Th><span className="sr-only">Actions</span></Th></>}>
                    {items.map((i) => (
                      <tr key={i.id}>
                        <Td className="min-w-40">
                          <span className="font-medium">{i.name}</span> {!i.active ? <Badge>Not in use</Badge> : i.onHand < 0 ? <Badge tone="crit">Below zero</Badge> : i.low && <Badge tone="warn">Low</Badge>}
                          <span className="block text-xs text-signal">{i.productId ? `Each ${productName(i.productId) ?? "sale"} sold uses ${qtyOf(i, i.perSale)}` : i.reorder !== undefined ? `Buy more at ${qtyOf(i, i.reorder)}` : ""}</span>
                        </Td>
                        <Td right className={i.onHand < 0 ? "text-crit" : undefined}>{qtyOf(i)}</Td>
                        <Td right>{num(i.cost)}</Td>
                        <Td right strong>{num(i.value)}</Td>
                        <Td right>
                          {i.active && <Button small variant="ghost" aria-label={`Receive ${i.name}`} onClick={() => open({ kind: "move", move: "receive", itemId: i.id })}>Receive</Button>}
                          <Button small variant="ghost" aria-label={`Edit ${i.name}`} onClick={() => open({ kind: "item", item: i })}>Edit</Button>
                        </Td>
                      </tr>
                    ))}
                  </Table>
                </Card>
              )}
            </>
          ) : tab === "moves" ? (
            data.moves.length === 0 ? <Empty>Nothing has come in or gone out yet.</Empty> : (
              <Card>
                <Table caption="Stock in and out" head={<><Th>Date</Th><Th>Item</Th><Th>What happened</Th><Th right>Quantity</Th><Th><span className="sr-only">Delete</span></Th></>}>
                  {data.moves.map((m) => (
                    <tr key={m.id}>
                      <Td className="whitespace-nowrap">{fmtDay(m.date)}</Td>
                      <Td className="min-w-32 font-medium">{m.itemName}</Td>
                      <Td className="min-w-32">{KIND[m.kind]}{m.note && <span className="block text-xs text-signal">{m.note}</span>}</Td>
                      <Td right>{m.qty > 0 ? "+" : ""}{fmtQty(m.qty)} {unitOf(m.itemId)}</Td>
                      <Td right>{m.kind !== "count" && m.kind !== "sold" && !m.entryId && !(data.counts[0] && m.date < data.counts[0].date) && <Button small variant="ghost" aria-label={`Delete ${KIND[m.kind].toLowerCase()} ${m.itemName}`} onClick={() => open({ kind: "delete", move: m })}>Delete</Button>}</Td>
                    </tr>
                  ))}
                </Table>
                <p className="mt-2 text-xs text-signal">The last 100. Sales of linked menu products come off what is on hand without a line here. Goods that came in with a bill or a payment are taken off by undoing that bill or payment.</p>
              </Card>
            )
          ) : data.counts.length === 0 ? <Empty>Stock has not been counted yet. Count it at least at the end of each month.</Empty> : (
            <Card>
              <Table caption="Stock counts" head={<><Th>Date</Th><Th>Counted by</Th><Th right>Stock worth</Th><Th right>Change, TZS</Th><Th><span className="sr-only">Delete</span></Th></>}>
                {data.counts.map((c, n) => (
                  <tr key={c.id}>
                    <Td className="whitespace-nowrap">{fmtDay(c.date)}</Td>
                    <Td className="min-w-32">{c.staffName ?? "–"}{c.note && <span className="block text-xs text-signal">{c.note}</span>}</Td>
                    <Td right strong>{num(c.value)}</Td>
                    <Td right>{num(c.adjustment)}</Td>
                    <Td right>{n === 0 && !c.entryId && <Button small variant="ghost" aria-label={`Delete the count of ${fmtDay(c.date)}`} onClick={() => open({ kind: "uncount", count: c })}>Delete</Button>}</Td>
                  </tr>
                ))}
              </Table>
              <p className="mt-2 text-xs text-signal">Counted wrongly? Count again, or reverse the count in the Journal.</p>
            </Card>
          )}
        </div>
      </div>

      {dialog?.kind === "item" && <ItemForm item={dialog.item} items={data.items} onDone={done("Item saved.")} onClose={close} />}
      {dialog?.kind === "move" && <MoveForm kind={dialog.move} itemId={dialog.itemId} items={active} info={info} lastCount={data.counts[0]?.date} onDone={done(MOVE[dialog.move].saved)} onClose={close} />}
      {dialog?.kind === "count" && <CountSheet lastCount={data.counts[0]?.date} info={info} onDone={done("Count saved.")} onClose={close} />}
      {dialog?.kind === "uncount" && <DeleteDialog title="Delete this count" message={`The count of ${fmtDay(dialog.count.date)} changed nothing in the books. Deleting it lets an earlier day be counted.`} path={`/books/stock/count/${dialog.count.id}`} onDone={done("Count deleted.")} onClose={close} />}
      {dialog?.kind === "delete" && <DeleteDialog title="Delete this line" message={`${KIND[dialog.move.kind]}: ${fmtQty(Math.abs(dialog.move.qty))} ${unitOf(dialog.move.itemId)} of ${dialog.move.itemName} on ${fmtDay(dialog.move.date)}. Stock on hand goes back to what it was without it.`} path={`/books/stock/moves/${dialog.move.id}`} onDone={done("Line deleted.")} onClose={close} />}
    </>
  );
}

function ItemForm({ item, items, onDone, onClose }: { item?: StockItem; items: StockItem[]; onDone: () => void; onClose: () => void }) {
  const { products } = useStore();
  const f = useSubmit(onDone);
  const [newId] = useState(uuid);
  const cost0 = item ? item.cost.toLocaleString("en-US") : "";
  const [name, setName] = useState(item?.name ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [cost, setCost] = useState(cost0);
  const [reorder, setReorder] = useState(item?.reorder === undefined ? "" : String(item.reorder / 1000));
  const [productId, setProductId] = useState(item?.productId ?? "");
  const [perSale, setPerSale] = useState(String((item?.perSale ?? 1000) / 1000));
  const [active, setActive] = useState(item?.active ?? true);
  const taken = new Set(items.filter((i) => i.active && i.id !== item?.id).map((i) => i.productId));
  const choices = products.filter((p) => !taken.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));

  function submit() {
    const r = reorder.trim() ? parseQty(reorder) : undefined, per = parseQty(perSale), c = parseMoney(cost);
    if (r === null) return f.setError("“Buy more at” must be a quantity like 5 or 2.5");
    if (productId && !per) return f.setError("Enter how much each sale uses, like 1 or 0.25");
    f.submit(`/books/stock/${item?.id ?? newId}`, {
      name: name.trim(), unit: unit.trim(), active,
      ...(c !== null && cost !== cost0 ? { cost: c } : {}),   // unchanged: leave the running average alone
      ...(r !== undefined ? { reorder: r } : {}), ...(productId ? { productId, perSale: per } : {}),
    }, "PUT");
  }
  return (
    <Modal title={item ? "Edit item" : "Add item"} onClose={onClose}>
      <FormShell onSubmit={submit} busy={f.busy} error={f.error} action="Save" onCancel={onClose}>
        <TextField label="Name" required max={80} value={name} onChange={setName} />
        <Field label="Counted in" hint="One unit for buying, counting and using">{(id, d) => <>
          <Input id={id} aria-describedby={d} list="stock-units" required pattern=".*\S.*" title="Cannot be blank" maxLength={20} placeholder="kg, litre, piece…" value={unit} onChange={(e) => setUnit(e.target.value)} />
          <datalist id="stock-units">{["kg", "g", "litre", "ml", "piece", "bottle", "crate", "packet", "box", "tray"].map((u) => <option key={u} value={u} />)}</datalist>
        </>}</Field>
        <MoneyField label={`${item ? "Average cost" : "Cost"} of one ${unit.trim() || "unit"} (TZS)`} value={cost} onChange={setCost} hint="Without VAT you can claim back. It is kept up to date from what you buy." />
        <QtyField label="Buy more at (optional)" value={reorder} onChange={setReorder} hint={`Marked low at or under this many ${unit.trim() || "units"}`} />
        <Field label="Menu product (optional)" hint="Stock falls by itself when this product is sold">{(id, d) => (
          <Select id={id} aria-describedby={d} value={productId} onChange={(e) => setProductId(e.target.value)}>
            <option value="">Not linked</option>
            {item?.productId && !choices.some((p) => p.id === item.productId) && <option value={item.productId}>Removed product</option>}
            {choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        )}</Field>
        {productId && <QtyField label={`Each sale uses (${unit.trim() || "units"})`} required value={perSale} onChange={setPerSale} hint="Parts of a unit are fine, like 0.25" />}
        {item && <div className="flex items-center justify-between gap-3 text-sm"><span>Still in use</span><Toggle label="Still in use" checked={active} onChange={setActive} /></div>}
      </FormShell>
    </Modal>
  );
}

const MOVE: Record<MoveKind, { button: string; title: string; text: string; action: string; saved: string; sign: 1 | -1 }> = {
  receive: { button: "Receive", title: "Receive goods", action: "Add to stock", saved: "Added to stock.", sign: 1, text: "For goods already paid for or recorded elsewhere. If you are paying now use Money out, and for a bill use Suppliers: both can add the goods to stock at the same time." },
  waste: { button: "Wasted", title: "Wasted goods", action: "Take off stock", saved: "Taken off stock.", sign: -1, text: "Spoiled, broken or thrown away." },
  use: { button: "Used", title: "Used goods", action: "Take off stock", saved: "Taken off stock.", sign: -1, text: "Used in the kitchen, for staff meals or samples. Items linked to a menu product fall by themselves when it is sold." },
};
function MoveForm({ kind, itemId: initial, items, info, lastCount, onDone, onClose }: { lastCount?: string; kind: MoveKind; itemId?: string; items: StockItem[]; info: Info; onDone: () => void; onClose: () => void }) {
  const m = MOVE[kind];
  const f = useSubmit(onDone);
  const [itemId, setItemId] = useState(initial ?? "");
  const [date, setDate] = useState(info.today);
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState("");
  const [note, setNote] = useState("");
  const item = items.find((i) => i.id === itemId), q = parseQty(qty), c = parseMoney(cost);
  function submit() {
    if (!q) return f.setError("Enter a quantity like 2 or 1.5");
    f.submit("/books/stock/moves", { id: f.id, itemId, date, kind, qty: q, ...(kind === "receive" && c !== null ? { cost: c } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
  }
  return (
    <Modal title={m.title} onClose={onClose}>
      <FormShell onSubmit={submit} busy={f.busy} error={f.error} action={m.action} onCancel={onClose}>
        <p className="text-sm text-signal">{m.text}</p>
        <Field label="Item" hint={item && `${qtyOf(item)} on hand`}>{(id, d) => (
          <Select id={id} aria-describedby={d} required value={itemId} onChange={(e) => setItemId(e.target.value)}><option value="" disabled>Choose…</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select>
        )}</Field>
        <QtyField label={`Quantity${item ? ` (${item.unit})` : ""}`} required value={qty} onChange={setQty} hint={item && q && m.sign < 0 && q > item.onHand ? `Only ${qtyOf(item)} on hand. If there is more, count it first.` : item && q ? `Leaves ${qtyOf(item, item.onHand + m.sign * q)} on hand` : "Parts of a unit are fine, like 0.5"} />
        {kind === "receive" && <MoneyField label={`Cost of one ${item?.unit ?? "unit"} (TZS, optional)`} value={cost} onChange={setCost} hint={item && `Leave blank to use the average, ${formatTzs(item.cost)}`} />}
        <DateField value={date} onChange={setDate} min={lastCount && lastCount > firstOpenDay(info) ? lastCount : firstOpenDay(info)} max={info.today} />
        <TextField label={kind === "waste" ? "What happened (optional)" : "Note (optional)"} value={note} onChange={setNote} />
      </FormShell>
    </Modal>
  );
}

function CountSheet({ lastCount, info, onDone, onClose }: { lastCount?: string; info: Info; onDone: () => void; onClose: () => void }) {
  // Counts go forward: an earlier day would upset the counts after it.
  const open = firstOpenDay(info), min = lastCount && lastCount >= open ? lastCount : open;
  const [date, setDate] = useState(info.today);
  const { data, error, loading, reload } = useApi<View>(date ? `/books/stock?asOf=${date}` : null);   // what the books say on that day
  const f = useSubmit(onDone);
  const [note, setNote] = useState("");
  const [typed, setTyped] = useState<Record<string, string>>({});
  const items = data?.items.filter((i) => i.active).sort(byName) ?? [];
  const rows = items.map((i) => {
    const raw = (typed[i.id] ?? "").trim(), counted = raw ? parseQty(raw) : null;
    const diff = counted === null ? null : counted - i.onHand;
    return { i, counted, bad: raw !== "" && counted === null, diff, effect: counted === null ? 0 : Math.round((counted * i.cost) / 1000) - i.value };
  });
  const entered = rows.filter((r) => r.counted !== null), effect = rows.reduce((t, r) => t + r.effect, 0);
  const ledger = data?.ledger ?? 0, after = (data?.value ?? 0) + effect, change = after - ledger;

  function submit() {
    const bad = rows.find((r) => r.bad);
    if (bad) return f.setError(`${bad.i.name}: enter a quantity like 2 or 1.5`);
    if (!entered.length) return f.setError("Enter at least one count");
    f.submit("/books/stock/count", { id: f.id, date, items: entered.map((r) => ({ itemId: r.i.id, qty: r.counted })), ...(note.trim() ? { note: note.trim() } : {}) });
  }
  // Enter goes to the next item instead of saving a half-finished sheet.
  function next(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const all = [...(e.currentTarget.form?.querySelectorAll<HTMLInputElement>("input[data-count]") ?? [])];
    all[all.indexOf(e.currentTarget) + 1]?.focus();
  }
  if (min > info.today) return <Modal title="Count stock" onClose={onClose}><Notice>Stock was already counted today. Count again tomorrow, or reverse today&apos;s count in the Journal first.</Notice></Modal>;
  return (
    <Modal title="Count stock" onClose={onClose} wide sticky>
      <FormShell onSubmit={submit} busy={f.busy} error={f.error} action={`Save count (${entered.length} of ${items.length})`} onCancel={onClose}>
        <p className="text-sm text-signal">Enter what is really there. Anything left blank was not counted and keeps what the books say; type 0 when there is none.</p>
        <DateField label="Counted at the end of" value={date} onChange={setDate} min={min} max={info.today} />
        {error ? <ErrorState message={error} onRetry={reload} /> : !data ? <Loading /> : <div className={cx("space-y-4", loading && "opacity-50")} aria-busy={loading}>
        <Table caption="Count sheet" head={<><Th>Item</Th><Th right>Books say</Th><Th>Counted</Th><Th right>Difference</Th><Th right>Worth, TZS</Th></>}>
          {rows.map(({ i, bad, diff, effect }) => (
            <tr key={i.id}>
              <Td className="min-w-28"><span className="font-medium">{i.name}</span><span className="block text-xs text-signal">{i.unit}</span></Td>
              <Td right>{fmtQty(i.onHand)}</Td>
              <Td><Input data-count aria-label={`${i.name}, counted in ${i.unit}`} aria-invalid={bad || undefined} inputMode="decimal" autoComplete="off" className={cx("tnum w-24! px-2!", bad && "border-crit!")} value={typed[i.id] ?? ""} onKeyDown={next} onChange={(e) => setTyped({ ...typed, [i.id]: e.target.value.replace(",", ".") })} /></Td>
              <Td right className={diff ? (diff < 0 ? "text-warn" : "text-teal-hi") : undefined}>{diff === null ? "" : diff === 0 ? "Same" : `${diff > 0 ? "+" : "−"}${fmtQty(Math.abs(diff))}`}</Td>
              <Td right>{diff === null ? "" : num(effect)}</Td>
            </tr>
          ))}
        </Table>
        <div aria-live="polite" className="space-y-1 rounded-xl border border-line bg-raised p-3 text-sm">
          <p className="flex justify-between gap-3"><span className="text-signal">Counted against the books</span><span className="tnum">{num(effect)}</span></p>
          <p className="flex justify-between gap-3 font-semibold"><span>Stock worth after this count, about</span><span className="tnum">{formatTzs(after)}</span></p>
          <p className="text-xs text-signal">{change === 0 ? "The statements already show this." : `The statements show ${formatTzs(ledger)} for that day, so cost of sales goes ${change > 0 ? "down" : "up"} by ${formatTzs(Math.abs(change))}.`}</p>
        </div>
        </div>}
        <TextField label="Note (optional)" value={note} onChange={setNote} />
      </FormShell>
    </Modal>
  );
}
