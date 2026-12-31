import { z } from "zod";
import { LINES, type Account, type AccountType, type Line } from "../../lib/books.ts";
import { all, bool, get, run } from "../db.ts";
import { conflict, notFound, text, unprocessable } from "../http.ts";
import type { BizRow } from "../auth.ts";
import { readMethods } from "../views.ts";

/** Accounts the code posts to by number. */
export const A = {
  BANK: "1000", CASH: "1010", PETTY: "1020", CARD: "1040", STOCK: "1100", ADVANCES: "1220", SUPPLIERS: "2000", PART_PAID: "2050", LOAN_CURRENT: "2060",
  PAYE: "2100", NSSF: "2110", WCF: "2120", SDL: "2130", VAT_OUT: "2140", VAT_IN: "2145", VAT_OWED: "2147", TAX_OWED: "2150",
  CAPITAL: "3000", RETAINED: "3100", SALES: "4000", DISCOUNTS: "4080", REFUNDS: "4090", DISPOSAL_GAIN: "4110",
  STOCK_CHANGE: "5090", WAGES: "6000", NSSF_COST: "6020", WCF_COST: "6022", SDL_COST: "6024", CASH_SHORT: "6195", BANK_CHARGES: "6300",
  DEPRECIATION: "6400", INCOME_TAX: "7000",
} as const;
const METHOD_ACCOUNT: Record<string, string> = {
  cash: A.CASH, mpesa: "1031", tigopesa: "1032", airtelmoney: "1033", halopesa: "1034", card: A.CARD,
};

type Def = [code: string, name: string, line: Line, flags?: string];   // flags: c = contra, s = system
export const CHART: Def[] = [
  ["1000", "Bank account", "CASH", "s"], ["1010", "Cash on hand", "CASH", "s"], ["1020", "Petty cash", "CASH", "s"],
  ["1031", "M-Pesa", "CASH", "s"], ["1032", "Tigo Pesa / Mixx by Yas", "CASH", "s"], ["1033", "Airtel Money", "CASH", "s"], ["1034", "HaloPesa", "CASH", "s"],
  ["1040", "Card takings awaiting settlement", "CASH", "s"],
  ["1100", "Stock on hand", "INVENTORY", "s"], ["1200", "Trade receivables", "RECEIVABLES"],
  ["1210", "Prepayments and deposits", "CURRENT_ASSETS"], ["1220", "Staff advances", "CURRENT_ASSETS", "s"],
  ["1500", "Furniture and fittings, at cost", "NON_CURRENT_ASSETS", "s"], ["1505", "Furniture and fittings, depreciation to date", "NON_CURRENT_ASSETS", "cs"],
  ["1510", "Plant and machinery, at cost", "NON_CURRENT_ASSETS", "s"], ["1515", "Plant and machinery, depreciation to date", "NON_CURRENT_ASSETS", "cs"],
  ["1520", "Kitchen equipment, at cost", "NON_CURRENT_ASSETS", "s"], ["1525", "Kitchen equipment, depreciation to date", "NON_CURRENT_ASSETS", "cs"],
  ["1530", "Computers, at cost", "NON_CURRENT_ASSETS", "s"], ["1535", "Computers, depreciation to date", "NON_CURRENT_ASSETS", "cs"],
  ["1540", "Shop fit-out, at cost", "NON_CURRENT_ASSETS", "s"], ["1545", "Shop fit-out, depreciation to date", "NON_CURRENT_ASSETS", "cs"],
  ["1550", "Motor vehicles, at cost", "NON_CURRENT_ASSETS", "s"], ["1555", "Motor vehicles, depreciation to date", "NON_CURRENT_ASSETS", "cs"],
  ["2000", "Suppliers", "CURRENT_LIABILITIES", "s"], ["2010", "Accrued expenses", "CURRENT_LIABILITIES"], ["2050", "Part-payments on open orders", "CURRENT_LIABILITIES", "s"],
  ["2060", "Loans, due within a year", "CURRENT_LIABILITIES", "s"],
  ["2100", "PAYE due to TRA", "CURRENT_LIABILITIES", "s"], ["2110", "NSSF due", "CURRENT_LIABILITIES", "s"], ["2120", "WCF due", "CURRENT_LIABILITIES", "s"], ["2130", "SDL due to TRA", "CURRENT_LIABILITIES", "s"],
  ["2140", "VAT on sales", "CURRENT_LIABILITIES", "s"], ["2145", "VAT on purchases", "CURRENT_LIABILITIES", "cs"], ["2147", "VAT owed to TRA", "CURRENT_LIABILITIES", "s"],
  ["2150", "Income tax owed", "CURRENT_LIABILITIES", "s"], ["2200", "Loans, due after a year", "NON_CURRENT_LIABILITIES", "s"],
  ["3000", "Capital contributed by owner", "EQUITY_CAPITAL", "s"], ["3100", "Retained earnings brought forward", "EQUITY_RETAINED", "s"], ["3200", "Owner withdrawals", "EQUITY_DRAWINGS", "cs"],
  ["4000", "Sales", "REVENUE", "s"], ["4080", "Discounts given", "REVENUE", "cs"], ["4090", "Refunds to customers", "REVENUE", "cs"],
  ["4100", "Other income", "OTHER_INCOME"], ["4110", "Gain or loss on selling equipment", "OTHER_INCOME", "s"],
  ["5000", "Purchases, goods for sale", "COST_OF_SALES"], ["5010", "Purchases, packaging", "COST_OF_SALES"], ["5090", "Movement in stock", "COST_OF_SALES", "s"],
  ["6000", "Salaries and wages", "STAFF_COSTS", "s"], ["6020", "NSSF, employer share", "STAFF_COSTS", "s"], ["6022", "WCF", "STAFF_COSTS", "s"], ["6024", "SDL", "STAFF_COSTS", "s"],
  ["6030", "Staff welfare and medical", "STAFF_COSTS"], ["6040", "Overtime and casual labour", "STAFF_COSTS"],
  ["6100", "Rent", "ADMIN_EXPENSES"], ["6110", "Electricity and gas", "ADMIN_EXPENSES"], ["6115", "Water", "ADMIN_EXPENSES"], ["6120", "Internet and airtime", "ADMIN_EXPENSES"],
  ["6130", "Transport and delivery", "ADMIN_EXPENSES"], ["6140", "Repairs and maintenance", "ADMIN_EXPENSES"], ["6145", "Security", "ADMIN_EXPENSES"],
  ["6150", "Cleaning and consumables", "ADMIN_EXPENSES"], ["6160", "Software and subscriptions", "ADMIN_EXPENSES"], ["6170", "Licences and permits", "ADMIN_EXPENSES"],
  ["6175", "Insurance", "ADMIN_EXPENSES"], ["6180", "Marketing", "ADMIN_EXPENSES"], ["6185", "Accounting, audit and legal fees", "ADMIN_EXPENSES"],
  ["6190", "Other running costs", "ADMIN_EXPENSES"], ["6195", "Cash short and over", "ADMIN_EXPENSES", "s"],
  ["6300", "Bank and mobile money charges", "FINANCE_COSTS", "s"], ["6310", "Loan interest", "FINANCE_COSTS"],
  ["6400", "Depreciation", "DEPRECIATION", "s"], ["7000", "Income tax", "TAX", "s"],
];

export interface AccountRow { code: string; name: string; type: AccountType; line: Line; contra: number; system: number; active: number }
/** Assets and expenses are natural debits. `signed` is debit-positive. */
export const natural = (type: AccountType, signed: number) => (signed === 0 ? 0 : type === "ASSET" || type === "EXPENSE" ? signed : -signed);

export const defaultAccounts = (): AccountRow[] => CHART.map(([code, name, line, f = ""]) =>
  ({ code, name, line, type: LINES[line], contra: f.includes("c") ? 1 : 0, system: f.includes("s") ? 1 : 0, active: 1 }));
export function seedChart(businessId: string) {
  for (const a of defaultAccounts())
    run("INSERT OR IGNORE INTO accounts (businessId, code, name, type, line, contra, system) VALUES (?,?,?,?,?,?,?)", businessId, a.code, a.name, a.type, a.line, a.contra, a.system);
}
export const accounts = (businessId: string) => all<AccountRow>("SELECT * FROM accounts WHERE businessId = ? ORDER BY code", businessId);
export const account = (businessId: string, code: string) => get<AccountRow>("SELECT * FROM accounts WHERE businessId = ? AND code = ?", businessId, code);
export const toAccount = (a: AccountRow, signed = 0): Account =>
  ({ code: a.code, name: a.name, type: a.type, line: a.line, contra: bool(a.contra), system: bool(a.system), active: bool(a.active), balance: natural(a.type, signed) });

/** The accounts of the methods the business added, each on the code it gets when the books are set up. Removed ones hold their place, so no code moves. */
export function addedAccounts(businessId: string): (AccountRow & { method: string; removed?: boolean })[] {
  const taken = new Set(CHART.map(([code]) => code));
  let n = 1035;
  return readMethods(get("SELECT paymentMethods FROM businesses WHERE id = ?", businessId)?.paymentMethods).filter((m) => !(m.id in METHOD_ACCOUNT)).map((m) => {
    while (taken.has(String(n))) n++;
    return { code: String(n++), name: m.name ?? "Other payments", type: "ASSET", line: "CASH", contra: 0, system: 1, active: 1, method: m.id, removed: m.removed };
  });
}
/** Where money paid by a method lands. One the business added has its own account, opened here on the next free code after the mobile money ones. */
export function methodAccount(businessId: string, method: string): string {
  const own = METHOD_ACCOUNT[method] ?? get<{ code: string }>("SELECT code FROM accounts WHERE businessId = ? AND method = ?", businessId, method)?.code;
  if (own) return own;
  const used = new Set(accounts(businessId).map((a) => a.code));
  const planned = addedAccounts(businessId).find((a) => a.method === method);
  let n = Number(planned?.code ?? 1035);
  while (used.has(String(n))) n++;
  const name = planned?.name ?? "Other payments";
  run("INSERT INTO accounts (businessId, code, name, type, line, system, method) VALUES (?,?,?,'ASSET','CASH',1,?)", businessId, String(n), name, method);
  return String(n);
}
/** The account follows the method's name, unless the books gave it a name of its own. */
export const renameMethodAccount = (businessId: string, method: string, from: string, to: string) =>
  run("UPDATE accounts SET name = ? WHERE businessId = ? AND method = ? AND name = ?", to, businessId, method, from);

/** An active bank / cash / mobile money account, or 422. */
export function moneyAccount(businessId: string, code: string): AccountRow {
  const a = account(businessId, code);
  if (!a || a.line !== "CASH" || !a.active) throw unprocessable("Choose a bank, cash or mobile money account");
  return a;
}
/** Fixed asset classes: cost accounts, each paired with depreciation five codes above. */
export const depCode = (costCode: string) => String(Number(costCode) + 5);
export const isCostClass = (a: AccountRow | undefined): a is AccountRow => !!a && a.line === "NON_CURRENT_ASSETS" && !a.contra;

const CUSTOM_LINES = ["REVENUE", "OTHER_INCOME", "COST_OF_SALES", "STAFF_COSTS", "ADMIN_EXPENSES", "FINANCE_COSTS", "RECEIVABLES", "CURRENT_ASSETS", "CASH",
  "CURRENT_LIABILITIES", "NON_CURRENT_LIABILITIES", "EQUITY_CAPITAL", "EQUITY_DRAWINGS"] as const;
export const accountBody = z.object({ name: text(80), line: z.enum(CUSTOM_LINES).optional(), active: z.boolean().optional() });
export function putAccount(biz: BizRow, code: string, b: z.infer<typeof accountBody>) {
  if (!/^[1-9]\d{3}$/.test(code)) throw unprocessable("Account codes are four digits");
  const ex = account(biz.id, code);
  if (!ex) {
    if (!get("SELECT 1 FROM accounts WHERE businessId = ?", biz.id)) throw conflict("books_not_set_up", "Set up the books first");
    if (!b.line) throw unprocessable("line is required for a new account");
    if (LINES[b.line] !== TYPE_BY_DIGIT[code[0]]) throw unprocessable(`Codes starting with ${code[0]} are ${TYPE_BY_DIGIT[code[0]]?.toLowerCase() ?? "reserved"} accounts`);
    run("INSERT INTO accounts (businessId, code, name, type, line, contra) VALUES (?,?,?,?,?,?)", biz.id, code, b.name, LINES[b.line], b.line, b.line === "EQUITY_DRAWINGS" ? 1 : 0);
  } else {
    if (b.line && b.line !== ex.line) {
      if (ex.system) throw conflict("system_account", "The system posts to this account; it cannot be moved");
      if (get("SELECT 1 FROM entry_lines WHERE businessId = ? AND code = ?", biz.id, code)) throw conflict("account_in_use", "An account that has been posted to keeps its place in the statements");
      if (LINES[b.line] !== ex.type) throw unprocessable("An account keeps its type");
    }
    if (b.active === false) {
      if (ex.system) throw conflict("system_account", "The system posts to this account; it cannot be retired");
      if (get<{ s: number }>("SELECT COALESCE(SUM(amount), 0) s FROM entry_lines WHERE businessId = ? AND code = ?", biz.id, code)!.s !== 0 && ex.type !== "INCOME" && ex.type !== "EXPENSE")
        throw conflict("account_in_use", "Clear this account's balance before retiring it");
    }
    run("UPDATE accounts SET name = ?, line = ?, contra = ?, active = ? WHERE businessId = ? AND code = ?",
      b.name, b.line ?? ex.line, b.line && b.line !== ex.line ? (b.line === "EQUITY_DRAWINGS" ? 1 : 0) : ex.contra, b.active === undefined ? ex.active : b.active ? 1 : 0, biz.id, code);
  }
  const row = account(biz.id, code);
  if (!row) throw notFound("Account");
  return { view: toAccount(row, get<{ s: number }>("SELECT COALESCE(SUM(amount), 0) s FROM entry_lines WHERE businessId = ? AND code = ?", biz.id, code)!.s), created: !ex };
}
const TYPE_BY_DIGIT: Record<string, AccountType> = { 1: "ASSET", 2: "LIABILITY", 3: "EQUITY", 4: "INCOME", 5: "EXPENSE", 6: "EXPENSE", 7: "EXPENSE" };
