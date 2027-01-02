// Home page shapes (SPEC §12): today's till, the month so far, what needs doing next, who is in.
export type AttentionTone = "critical" | "warn" | "info";
/** One thing that needs doing: what, why in plain words, and the page that fixes it. */
export interface Attention { key: string; tone: AttentionTone; title: string; detail: string; href: string; amount?: number }

export interface HomeTill {
  /** Paid takings today (after discounts), orders paid today, and takings per method (change netted off cash). */
  gross: number; orders: number; byMethod: Record<string, number>;
  open: { orders: number; value: number };
  /** Paid takings on the same weekday last week, up to the same time of day. */
  lastWeekGross: number;
  /** Paid takings of the last 14 days, oldest first, today last. Days without sales are there too. */
  days: { date: string; orders: number; gross: number }[];
}

export interface HomeView {
  /** EAT day, YYYY-MM-DD. */
  today: string;
  /** Owner and manager only. */
  till?: HomeTill;
  /** Sales so far this month; `profit` (provisional: the month is not closed) only once the books are set up. */
  month: { month: string; gross: number; profit?: number };
  /** Worst first. */
  attention: Attention[];
  /** People clocked in now. */
  clockedIn: { employeeId: string; name: string; since: number }[];
  /** Someone on the payroll is linked to a login, so "who is in" means something. */
  clocks: boolean;
}
