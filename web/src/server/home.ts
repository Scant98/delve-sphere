// Home (SPEC §12): a short daily summary and the list of what needs doing. Reads only.
import type { Attention, AttentionTone, HomeView } from "../lib/home.ts";
import { formatTzs as T } from "../lib/money.ts";
import { all, get } from "./db.ts";
import { summary } from "./reports.ts";
import { DAY, eatDateToMs, eatDayStart } from "./time.ts";
import type { BizRow, StaffRow } from "./auth.ts";
import { checks } from "./books/close.ts";
import { addDays, addMonths, booksRow, closedThrough, monthOf, monthStart, today } from "./books/ledger.ts";
import { payrollState } from "./books/people.ts";
import { statements } from "./books/statements.ts";
import { stockView } from "./books/stock.ts";
import { vatDeclared, vatHeld } from "./books/tax.ts";

const RANK: Record<AttentionTone, number> = { critical: 0, warn: 1, info: 2 };
const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;
const list = (names: string[], max = 3) => names.length <= max ? names.join(", ") : `${names.slice(0, max).join(", ")} and ${names.length - max} more`;
/** "November 2026" */
const monthName = (m: string) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const sum = (sql: string, ...p: (string | number)[]) => get<{ s: number | null }>(sql, ...p)!.s ?? 0;

/** Paid takings per day, oldest first, today last. */
export function lastDays(biz: BizRow, count: number, now = Date.now()) {
  const to = today(now), from = addDays(to, 1 - count), got = new Map(summary(biz, new URLSearchParams({ from, to }), now).byDay.map((d) => [d.date, d]));
  return Array.from({ length: count }, (_, i) => { const date = addDays(from, i); return got.get(date) ?? { date, orders: 0, gross: 0 }; });
}

export function homeView(biz: BizRow, staff: StaffRow, now = Date.now()): HomeView {
  const day = today(now), cur = monthOf(day), till = staff.role === "owner" || staff.role === "manager";
  const start = eatDayStart(now), b = booksRow(biz.id), from = b.booksFrom;
  const attention: Attention[] = [];
  const add = (a: Attention) => attention.push(a);

  // ---------- the books ----------
  if (!from) {
    add({ key: "books_setup", tone: "info", title: "Set up the books", href: "/books",
      detail: staff.role === "manager" ? "Profit, VAT, payroll and month end start once the owner or the accountant sets up the books."
        : "Choose the day the books start and enter what the business owns and owes. Till sales then post themselves." });
  } else {
    const closed = closedThrough(biz.id), lastEnded = addMonths(cur, -1);
    const firstOpen = closed && closed >= monthOf(from) ? addMonths(closed, 1) : monthOf(from);

    // Months that have ended and are not closed; the oldest is the one to close next.
    if (firstOpen <= lastEnded) {
      let count = 0;
      for (let m = firstOpen; m <= lastEnded; m = addMonths(m, 1)) count++;
      const failing = checks(biz, firstOpen, now).filter((c) => c.status === "fail").length;
      add({ key: "month_end", tone: count > 1 ? "critical" : "warn", href: "/month-end",
        title: count > 1 ? `${n(count, "month")} not closed` : `Close ${monthName(firstOpen)}`,
        detail: `${monthName(firstOpen)} has ended and is still open${count > 1 ? `, and ${n(count - 1, "later month")} after it` : ""}. `
          + (failing ? `${n(failing, "check")} to put right before it can close.` : "Every check passes: it is ready to close.") });
    }

    // VAT not declared for an ended month that can still take a return (the oldest; a later return carries the rest).
    for (let m = firstOpen; m <= lastEnded; m = addMonths(m, 1)) {
      const held = vatHeld(biz, m);
      if (vatDeclared(biz, m) || !held.any) continue;
      const due = 0 - held.out - held.in, deadline = `${addMonths(m, 1)}-20`;
      add({ key: "vat", tone: day > deadline ? "critical" : "warn", href: "/tax", amount: due,
        title: `Declare VAT for ${monthName(m)}`,
        detail: `${due >= 0 ? `${T(due)} is owed to the TRA` : `${T(-due)} is to come back from the TRA`}. The return is due by ${deadline}${day > deadline ? " and is late" : ""}.` });
      break;
    }

    // Last month's pay, while it can still be run.
    if (lastEnded >= monthOf(from) && !(closed && lastEnded <= closed)) {
      const due = payrollState(biz, lastEnded).due;
      if (due.length) {
        const gross = due.reduce((t, s) => t + s.gross, 0);
        add({ key: "payroll", tone: "warn", href: "/people", amount: gross, title: `Pay ${monthName(lastEnded)}`,
          detail: `${n(due.length, "person", "people")} not yet paid for ${monthName(lastEnded)}, ${T(gross)} before deductions.` });
      }
    }

    // Supplier bills: overdue, and due in the next 7 days.
    const bills = all<{ dueDate: string; owed: number; supplier: string }>(
      `SELECT b.dueDate, b.amount - COALESCE((SELECT SUM(amount) FROM bill_payments WHERE billId = b.id), 0) owed, s.name supplier
       FROM bills b JOIN suppliers s ON s.id = b.supplierId WHERE b.businessId = ? AND b.dueDate IS NOT NULL AND b.dueDate <= ? ORDER BY b.dueDate`,
      biz.id, addDays(day, 7)).filter((x) => x.owed > 0);
    const late = bills.filter((x) => x.dueDate < day), soon = bills.filter((x) => x.dueDate >= day);
    const suppliers = (l: typeof bills) => list([...new Set(l.map((x) => x.supplier))]);
    const owed = (l: typeof bills) => l.reduce((t, x) => t + x.owed, 0);
    if (late.length) add({ key: "bills_overdue", tone: "critical", href: "/suppliers", amount: owed(late),
      title: `${n(late.length, "bill")} overdue`, detail: `${T(owed(late))} past its due date, owed to ${suppliers(late)}.` });
    if (soon.length) add({ key: "bills_due", tone: "info", href: "/suppliers", amount: owed(soon),
      title: `${n(soon.length, "bill")} due this week`, detail: `${T(owed(soon))} to pay ${suppliers(soon)} by ${soon.at(-1)!.dueDate}.` });

    // Stock at or below its reorder level.
    const low = stockView(biz, new URLSearchParams(), now).items.filter((i) => i.low);
    if (low.length) add({ key: "stock_low", tone: "warn", href: "/stock", title: `Reorder ${n(low.length, "stock item")}`,
      detail: `${list(low.map((i) => i.name))} ${low.length === 1 ? "is" : "are"} at or below the reorder level.` });

    // Bank statement lines not yet ticked against the books.
    const bank = sum("SELECT COUNT(*) s FROM bank_lines WHERE businessId = ? AND entryId IS NULL AND ignored = 0", biz.id);
    if (bank) add({ key: "bank", tone: "info", href: "/bank", title: `Tick ${n(bank, "bank line")}`,
      detail: `${n(bank, "line")} from the bank statement ${bank === 1 ? "is" : "are"} not yet matched to the books.` });
  }

  // Money a provider reported that nobody has put on a bill.
  if (till) {
    const m = get<{ c: number; v: number | null }>("SELECT COUNT(*) c, SUM(amount) v FROM money_in WHERE businessId = ? AND status = 'waiting' AND at < ?", biz.id, now - 10 * 60_000)!;
    if (m.c) add({ key: "money_waiting", tone: "warn", href: "/live", amount: m.v ?? 0, title: `${n(m.c, "mobile payment")} on no bill`,
      detail: `${T(m.v ?? 0)} was received and is not on a bill yet. Choose the bill at the counter, or say under Live what it was for.` });
  }
  // Guests waiting for help. Yesterday's are no longer urgent, but still not solved.
  if (till) {
    const h = get<{ c: number }>("SELECT COUNT(*) c FROM issues WHERE businessId = ? AND status IN ('open','working') AND createdAt < ?", biz.id, now - 10 * 60_000)!.c;
    if (h) add({ key: "issues", tone: "critical", href: "/live", title: `${n(h, "guest problem")} not solved`, detail: `Open for more than 10 minutes. Answer in the till, under Messages.` });
  }
  // Orders left open from an earlier day (the till's job, not the accountant's).
  if (till) {
    const o = get<{ c: number; v: number | null }>("SELECT COUNT(*) c, SUM(total) v FROM orders WHERE businessId = ? AND status IN ('open','billing') AND createdAt < ?", biz.id, start)!;
    if (o.c) add({ key: "open_orders", tone: "warn", href: "/orders", amount: o.v ?? 0,
      title: `${n(o.c, "order")} left open from an earlier day`, detail: `${T(o.v ?? 0)} not yet paid or voided. Take payment or void ${o.c === 1 ? "it" : "them"} so the day's figures are right.` });
  }
  attention.sort((x, y) => RANK[x.tone] - RANK[y.tone]);

  // ---------- figures ----------
  const paidBetween = (a: number, z: number) => sum("SELECT SUM(total) s FROM orders WHERE businessId = ? AND status = 'paid' AND closedAt >= ? AND closedAt < ?", biz.id, a, z);
  let tillView: HomeView["till"];
  if (till) {
    const s = summary(biz, new URLSearchParams({ from: day }), now);
    const open = get<{ c: number; v: number | null }>("SELECT COUNT(*) c, SUM(total) v FROM orders WHERE businessId = ? AND status IN ('open','billing')", biz.id)!;
    tillView = { gross: s.gross, orders: s.orders, byMethod: s.byMethod, open: { orders: open.c, value: open.v ?? 0 }, lastWeekGross: paidBetween(start - 7 * DAY, now - 7 * DAY), days: lastDays(biz, 14, now) };
  }
  const month: HomeView["month"] = { month: cur, gross: paidBetween(eatDateToMs(monthStart(cur)), now + 1) };
  if (from) month.profit = statements(biz, new URLSearchParams({ to: day }), now).current.income.netProfit;

  const clockedIn = all<{ employeeId: string; name: string; since: number }>(
    "SELECT a.employeeId, e.name, a.inAt since FROM attendance a JOIN employees e ON e.id = a.employeeId WHERE a.businessId = ? AND a.outAt IS NULL ORDER BY a.inAt", biz.id);
  const clocks = !!get("SELECT 1 FROM employees WHERE businessId = ? AND staffId IS NOT NULL AND (leftOn IS NULL OR leftOn >= ?)", biz.id, day);

  return { today: day, ...(tillView ? { till: tillView } : {}), month, attention, clockedIn: clockedIn.map((c) => ({ ...c })), clocks };
}
