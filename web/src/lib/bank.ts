// Bank statement shapes (SPEC §11 "Bank statement") and the browser-side CSV reading. Pure: no DOM, no server.

export type BankStatus = "matched" | "unmatched" | "ignored";
export interface BankMatch { entryId: string; n: number; date: string; ref: string; memo: string }
export interface BankLine { id: string; date: string; description: string; amount: number; ref?: string; status: BankStatus; match?: BankMatch }
export interface LedgerLine { entryId: string; n: number; date: string; ref: string; memo: string; amount: number }
export interface BankView {
  account: string;
  accounts: { code: string; name: string }[];
  lines: BankLine[];                     // newest first, ≤ 1000
  counts: { unmatched: number; matched: number; ignored: number };
  statementBalance: number;              // Σ imported amounts
  ledgerBalance: number;                 // the books' balance of the account
  unmatchedLedger: LedgerLine[];         // in the imported date range, not ticked, ≤ 500
}
export interface ImportLine { date: string; description: string; amount: number; ref?: string }
export interface ImportResult { added: number; skipped: number; matched: number }

const MAX_MONEY = 100_000_000_000;

// ---------- CSV ----------
/** RFC 4180-ish: quoted fields, "" escapes, commas and newlines inside quotes, CRLF, a leading BOM. Blank rows are dropped. */
export function parseCsv(text: string): string[][] {
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  const endRow = () => { row.push(cell); if (row.some((c) => c.trim() !== "")) rows.push(row); row = []; cell = ""; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || row.length) endRow();
  return rows.map((r) => r.map((c) => c.trim()));
}

// ---------- amounts and dates ----------
/** "1,250,000.00" -> 1250000 · "-500" and "(500)" -> -500 · "" -> null · not a number -> NaN. Rounded to whole shillings. */
export function parseAmount(raw: string): number | null {
  let s = raw.replace(/\s|TZS|TSH/gi, "");
  if (s === "" || s === "-") return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.startsWith("-")) { neg = !neg; s = s.slice(1); }
  else if (s.startsWith("+")) s = s.slice(1);
  if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(s)) return NaN;
  const n = Math.round(Number(s.replace(/,/g, "")));
  return neg && n ? -n : n;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
/** YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY or DD Mon YYYY (a time after it is ignored) -> YYYY-MM-DD, or null. */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let y: number, m: number, d: number, r: RegExpMatchArray | null;
  if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]|$)/))) [y, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s|$)/))) [d, m, y] = [+r[1], +r[2], +r[3]];
  else if ((r = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*\.?[\s-](\d{4})(?:\s|$)/))) {
    m = MONTHS.indexOf(r[2].toLowerCase()) + 1;
    if (!m) return null;
    [d, y] = [+r[1], +r[3]];
  } else return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || y > 2099 || t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return t.toISOString().slice(0, 10);
}

// ---------- columns ----------
/** Column index per field; -1 = not in the file. Either `amount`, or `moneyIn` and/or `moneyOut`. */
export interface Mapping { date: number; description: number; amount: number; moneyIn: number; moneyOut: number; ref: number }
export const NO_MAPPING: Mapping = { date: -1, description: -1, amount: -1, moneyIn: -1, moneyOut: -1, ref: -1 };

const GUESS: Record<keyof Mapping, RegExp[]> = {
  date: [/^(transaction|txn|trans\.?|posting|post) date$/, /^date$/, /^value date$/, /date/],
  description: [/^description$/, /^narration$/, /^(transaction )?details$/, /^particulars$/, /description|narration|details|remarks|memo/],
  amount: [/^amount$/, /^amount \(?tzs\)?$/, /^(transaction )?amount/],
  moneyIn: [/^credits?$/, /^deposits?$/, /^money in$/, /^paid in$/, /credit|deposit|paid in|money in/],
  moneyOut: [/^debits?$/, /^withdrawals?$/, /^money out$/, /^paid out$/, /debit|withdrawal|paid out|money out/],
  ref: [/^ref(erence)?\.?( no\.?| number)?$/, /^(cheque|receipt|transaction) (no\.?|number|id)$/, /^ref|reference|receipt no/],
};
/** Best guesses from header names: earlier patterns win, a column is used once. */
export function guessMapping(header: string[]): Mapping {
  const h = header.map((c) => c.toLowerCase().replace(/\s+/g, " ").trim());
  const used = new Set<number>(), m = { ...NO_MAPPING };
  for (const key of ["date", "description", "moneyIn", "moneyOut", "amount", "ref"] as (keyof Mapping)[]) {
    for (const re of GUESS[key]) {
      const i = h.findIndex((c, j) => !used.has(j) && re.test(c));
      if (i >= 0) { m[key] = i; used.add(i); break; }
    }
  }
  if (m.amount >= 0 && (m.moneyIn >= 0 || m.moneyOut >= 0)) m.amount = -1;   // split columns are the clearer signal
  if (m.date >= 0 && /value/.test(h[m.date])) {                                // prefer the transaction date when both are there
    const t = h.findIndex((c, j) => j !== m.date && !used.has(j) && /date/.test(c) && !/value/.test(c));
    if (t >= 0) m.date = t;
  }
  return m;
}
/** Banks often put a few lines of account details above the table: the header is the first row that looks like one. */
export function findHeader(rows: string[][]): number {
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const g = guessMapping(rows[i]);
    if (g.date >= 0 && (g.amount >= 0 || g.moneyIn >= 0 || g.moneyOut >= 0)) return i;
  }
  return 0;
}

export interface ParseResult { lines: ImportLine[]; errors: { row: number; reason: string }[] }
/** Rows after the header -> import lines. `row` in errors is 1-based in the file. */
export function toLines(rows: string[][], header: number, m: Mapping): ParseResult {
  const out: ParseResult = { lines: [], errors: [] };
  const at = (r: string[], i: number) => (i >= 0 ? r[i] ?? "" : "");
  for (let i = header + 1; i < rows.length; i++) {
    const r = rows[i], fail = (reason: string) => out.errors.push({ row: i + 1, reason });
    const date = parseDate(at(r, m.date));
    if (!date) { fail(at(r, m.date) ? `“${at(r, m.date)}” is not a date` : "No date"); continue; }
    let amount: number;
    if (m.amount >= 0) {
      const a = parseAmount(at(r, m.amount));
      if (a === null || Number.isNaN(a)) { fail(a === null ? "No amount" : `“${at(r, m.amount)}” is not an amount`); continue; }
      amount = a;
    } else {
      const pin = parseAmount(at(r, m.moneyIn)), pout = parseAmount(at(r, m.moneyOut));
      if (Number.isNaN(pin) || Number.isNaN(pout)) { fail(`“${Number.isNaN(pin) ? at(r, m.moneyIn) : at(r, m.moneyOut)}” is not an amount`); continue; }
      amount = Math.abs(pin ?? 0) - Math.abs(pout ?? 0);
    }
    if (amount === 0) { fail("No amount"); continue; }
    if (Math.abs(amount) > MAX_MONEY) { fail("Amount too large"); continue; }
    const description = at(r, m.description).replace(/\s+/g, " ").slice(0, 200).trim() || at(r, m.ref).slice(0, 200) || (amount > 0 ? "Money in" : "Money out");
    const ref = at(r, m.ref).slice(0, 100);
    out.lines.push({ date, description, amount, ...(ref ? { ref } : {}) });
  }
  return out;
}

/** Split an import into requests of ≤ `max` lines, never splitting lines that share date, amount and description
 *  (the server numbers repeats of one of those within a request, so a re-import skips exactly the ones already there). */
export function chunkLines(lines: ImportLine[], max = 500): ImportLine[][] {
  const groups = new Map<string, ImportLine[]>();
  for (const l of lines) { const k = `${l.date}|${l.amount}|${l.description}`; groups.set(k, [...(groups.get(k) ?? []), l]); }
  const out: ImportLine[][] = [];
  let cur: ImportLine[] = [];
  for (const g of groups.values()) {
    if (cur.length && cur.length + g.length > max) { out.push(cur); cur = []; }
    cur.push(...g);
  }
  if (cur.length) out.push(cur);
  return out;
}
