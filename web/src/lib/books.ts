// SPEC §11 — books types shared by server and UI. Line amounts are signed: debit > 0, credit < 0.
export type AccountType = "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
/** Statement line -> account type. The order here is the order groups appear in. */
export const LINES = {
  REVENUE: "INCOME", COST_OF_SALES: "EXPENSE", OTHER_INCOME: "INCOME", STAFF_COSTS: "EXPENSE", ADMIN_EXPENSES: "EXPENSE",
  FINANCE_COSTS: "EXPENSE", DEPRECIATION: "EXPENSE", TAX: "EXPENSE",
  NON_CURRENT_ASSETS: "ASSET", INVENTORY: "ASSET", RECEIVABLES: "ASSET", CURRENT_ASSETS: "ASSET", CASH: "ASSET",
  CURRENT_LIABILITIES: "LIABILITY", NON_CURRENT_LIABILITIES: "LIABILITY",
  EQUITY_CAPITAL: "EQUITY", EQUITY_RETAINED: "EQUITY", EQUITY_DRAWINGS: "EQUITY",
} as const satisfies Record<string, AccountType>;
export type Line = keyof typeof LINES;
export const LINE_LABEL: Record<Line, string> = {
  REVENUE: "Revenue", COST_OF_SALES: "Cost of sales", OTHER_INCOME: "Other income", STAFF_COSTS: "Staff costs", ADMIN_EXPENSES: "Running costs",
  FINANCE_COSTS: "Finance costs", DEPRECIATION: "Depreciation", TAX: "Income tax",
  NON_CURRENT_ASSETS: "Property and equipment", INVENTORY: "Stock", RECEIVABLES: "Receivables", CURRENT_ASSETS: "Prepayments and advances", CASH: "Cash and bank",
  CURRENT_LIABILITIES: "Current liabilities", NON_CURRENT_LIABILITIES: "Long-term liabilities",
  EQUITY_CAPITAL: "Capital", EQUITY_RETAINED: "Retained earnings", EQUITY_DRAWINGS: "Owner withdrawals",
};

export interface Account {
  code: string; name: string; type: AccountType; line: Line; contra: boolean; system: boolean; active: boolean;
  /** Balance today in the account type's natural direction (assets/expenses: debit; others: credit). Contra balances are negative. */
  balance: number;
}
export interface PayrollCharges { paye: boolean; nssf: boolean; wcf: boolean; sdl: boolean }
export interface BooksInfo {
  /** null = not set up yet; `accounts` is then the default chart (for the set-up form) with zero balances. */
  from: string | null; suggestedFrom: string; today: string; yearEndMonth: number; incomeTaxPercent: number; vatRatePercent: number;
  payroll: PayrollCharges; closedThrough: string | null; accounts: Account[];
  /** Opening balances as entered (own direction), so set-up can be repeated. */
  opening: { code: string; amount: number }[];
}

export const SOURCES = ["sales", "manual", "money", "transfer", "bill", "bill_payment", "count", "stock", "payroll", "asset", "depreciation", "disposal", "vat", "tax", "opening", "reversal"] as const;
export type Source = (typeof SOURCES)[number];
export interface EntryLine { code: string; name: string; amount: number; note?: string }
export interface Entry {
  id: string; date: string; ref: string; memo: string; source: Source; staffName?: string; createdAt: number;
  reversalOf?: string; reversedBy?: string; lines: EntryLine[];
}
export interface AccountLedger {
  account: Account; from: string; to: string; opening: number; closing: number;   // signed, debit positive
  truncated: boolean;                                                             // only the newest lines are listed; `opening` is the balance before them
  lines: { entryId: string; date: string; ref: string; memo: string; source: Source; note?: string; amount: number; balance: number }[];
}

// ---------- statements (all figures in natural direction unless said) ----------
export interface StatementRow { code: string; name: string; value: number }
export interface StatementGroup { line: Line; label: string; rows: StatementRow[]; total: number }
export interface IncomeStatement {
  revenue: StatementGroup; costOfSales: StatementGroup; grossProfit: number; otherIncome: StatementGroup;
  /** Staff, running, finance, depreciation. */
  expenses: StatementGroup[]; totalExpenses: number; profitBeforeTax: number; tax: StatementGroup; netProfit: number;
}
export interface BalanceSheet {
  asOf: string; nonCurrentAssets: StatementGroup;
  /** Stock, receivables, prepayments, cash. */
  currentAssets: StatementGroup[]; totalCurrentAssets: number; totalAssets: number;
  currentLiabilities: StatementGroup; nonCurrentLiabilities: StatementGroup; totalLiabilities: number;
  capital: StatementGroup; retainedEarlier: number; profitThisYear: number; drawings: StatementGroup; totalEquity: number;
  /** totalAssets - totalLiabilities - totalEquity; anything but 0 is a bug. */
  difference: number;
}
export interface CashFlow {
  profitBeforeTax: number; depreciation: number; disposalGain: number;          // natural sign (gain > 0): deducted from profit, so show it as -disposalGain
  stockChange: number; receivablesChange: number; payablesChange: number; taxPaid: number; operating: number;   // signs as they affect cash
  assetsBought: number; assetsSold: number; investing: number;                   // as they affect cash: bought <= 0, sold >= 0
  capital: number; drawings: number; loans: number; financing: number;
  net: number; opening: number; closing: number;
  /** opening + net - closing; 0 unless something is wrong. */
  difference: number;
}
export interface EquityStatement {
  opening: number; capital: number; broughtForward: number; profit: number; drawings: number; closing: number; difference: number;
}
export interface TrialBalance { rows: { code: string; name: string; debit: number; credit: number }[]; debit: number; credit: number }
export interface PpeRow {
  code: string; name: string; costOpening: number; additions: number; disposals: number; costClosing: number;
  depOpening: number; charge: number; depRemoved: number; depClosing: number; netBookValue: number;
}
export interface Statements {
  from: string; to: string; income: IncomeStatement; balance: BalanceSheet; cash: CashFlow; equity: EquityStatement;
  trial: TrialBalance; ppe: { rows: PpeRow[]; total: Omit<PpeRow, "code" | "name"> };
  /** Percent to one decimal; null when there is no base. */
  ratios: { grossMargin: number | null; netMargin: number | null; staffToRevenue: number | null; currentRatio: number | null };
}
export interface StatementsResponse { range: { from: string; to: string }; compare?: { from: string; to: string }; current: Statements; prior?: Statements }

// ---------- money ----------
export interface MoneyCount { id: string; account: string; date: string; expected: number; counted: number; difference: number; note?: string; staffName?: string; createdAt: number }
export interface MoneyView {
  accounts: { code: string; name: string; active: boolean; balance: number; lastCount?: MoneyCount }[];
  /** Accounts offered as the other side of money out / money in. */
  outCodes: { code: string; name: string; line: Line }[]; inCodes: { code: string; name: string; line: Line }[];
  recent: Entry[];          // newest first, sources money + transfer + count, last 50
}
export interface StockPart { itemId: string; qty: number; amount: number }

// ---------- suppliers ----------
export interface Supplier { id: string; name: string; phone?: string; tin?: string; active: boolean; owed: number; overdue: number }
export interface Bill {
  id: string; supplierId: string; supplierName: string; number: string; date: string; dueDate?: string; amount: number; vat: number;
  code: string; codeName: string; memo?: string; opening: boolean; entryId?: string; paid: number; owed: number;
  payments: { id: string; date: string; account: string; amount: number; entryId: string }[];
}
export interface SuppliersView {
  suppliers: Supplier[]; bills: Bill[];                                     // every unpaid bill + the 100 newest paid ones; newest first
  /** By days since the bill date. */
  aging: { d30: number; d60: number; d90: number; over: number; total: number };
  /** 2000 in the ledger; should equal aging.total. */
  ledger: number; billCodes: { code: string; name: string; line: Line }[];
}

// ---------- stock ----------
export interface StockItem { id: string; name: string; unit: string; cost: number; reorder?: number; productId?: string; perSale: number; active: boolean; onHand: number; value: number; low: boolean }
export interface StockMove { id: string; itemId: string; itemName: string; date: string; kind: "receive" | "waste" | "use" | "count" | "sold"; qty: number; cost?: number; note?: string; entryId?: string; createdAt: number }
export interface StockCount { id: string; date: string; value: number; adjustment: number; note?: string; entryId?: string; staffName?: string; createdAt: number; lines: { itemId: string; expected: number; counted: number }[] }
export interface StockView { items: StockItem[]; value: number; ledger: number; moves: StockMove[]; counts: Omit<StockCount, "lines">[] }

// ---------- people ----------
export interface Employee {
  id: string; name: string; job?: string; phone?: string; email?: string; tin?: string; nssfNo?: string; payTo?: string; salary: number;
  paye: boolean; nssf: boolean; startedOn: string; leftOn?: string;
  /** The till login that clocks in for this person (SPEC §12). */
  staffId?: string;
}
export const ABSENCE_KINDS = ["annual", "sick", "maternity", "unpaid", "other"] as const;
export interface Absence { id: string; employeeId: string; fromDate: string; toDate: string; kind: (typeof ABSENCE_KINDS)[number]; paid: boolean; note?: string }
export interface PeopleView { employees: Employee[]; absences: Absence[]; monthlySalaries: number; payroll: PayrollCharges }
export interface Payslip {
  employeeId: string; name: string; month: string; salary: number; unpaidDays: number; cut: number; bonus: number; gross: number; nssfEmployee: number;
  taxable: number; paye: number; advance: number; net: number; nssfEmployer: number; wcf: number; sdl: number;
}
export type PayrollTotals = Omit<Payslip, "employeeId" | "name" | "month" | "unpaidDays" | "salary" | "cut" | "bonus"> & { employerCost: number };
export interface PayrollView {
  month: string; headcount: number; sdlApplies: boolean;
  due: Payslip[]; dueTotals: PayrollTotals;                                  // not yet paid this month (no bonus/advance)
  paid: (Payslip & { runId: string; entryId: string })[]; paidTotals: PayrollTotals;
  /** Owed now per ledger. */
  owed: { paye: number; nssf: number; wcf: number; sdl: number; advances: number };
}

// ---------- assets ----------
export interface Asset {
  id: string; name: string; code: string; className: string; cost: number; residual: number; boughtOn: string; months: number;
  openingDepreciation: number; depreciation: number; netBookValue: number; monthlyCharge: number; disposedOn?: string; proceeds?: number; entryId?: string; disposalEntryId?: string;
}
export interface AssetsView {
  assets: Asset[]; classes: { code: string; name: string }[];
  register: { cost: number; depreciation: number; netBookValue: number }; ledger: { cost: number; depreciation: number; netBookValue: number };
  month: string; due: { assetId: string; name: string; amount: number }[]; dueTotal: number; charged: number;
}

// ---------- tax ----------
export interface TaxView {
  month: string;
  vat: { rate: number; vrn?: string; salesNet: number; outputVat: number; inputVat: number; due: number; /** Held in 2140/2145 at month end: what the return would move (0 once declared). */ toDeclare: number; declared: boolean; declaredEntryId?: string; canDeclare: boolean; owed: number };
  turnover12m: number; vatThreshold: number;
  income: { from: string; to: string; ratePercent: number; profitBeforeTax: number; estimate: number; provided: number; toProvide: number; paid: number; owed: number };
}

// ---------- month end ----------
export interface Check { key: string; name: string; status: "pass" | "warn" | "fail"; detail: string }
export interface CloseView {
  month: string; closed: boolean; checks: Check[];
  months: { month: string; closed: boolean; closedAt?: number; closedBy?: string }[];   // booksFrom .. current month, newest first
}
