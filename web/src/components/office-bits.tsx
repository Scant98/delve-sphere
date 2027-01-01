// Shared by the till's pages in the back office: Home, Live, Orders, Reports, Settings and the rest.
import type { ReactNode } from "react";
import { Card, cx } from "./ui";

/** A link that looks like a button (ui.tsx Button). */
const LINK = "inline-flex min-h-11.5 shrink-0 items-center justify-center rounded-xl px-4 text-[0.9375rem] transition";
export const LINK_MAIN = `${LINK} accent-fill font-semibold hover:brightness-110`;
export const LINK_QUIET = `${LINK} bg-raised font-medium text-mist hover:bg-tint`;
export const TEXT_LINK = "font-medium text-teal-hi underline-offset-4 hover:underline";

export const chip = (on: boolean) => `min-h-11 shrink-0 rounded-xl px-3.5 text-[0.9375rem] whitespace-nowrap transition-colors ${on ? "bg-tint font-semibold text-teal-hi" : "bg-raised text-mist hover:bg-tint"}`;

/** A big amount: small TZS in front, always on one line. */
export const Amount = ({ n, className }: { n: number; className?: string }) => (
  <span className={cx("tnum whitespace-nowrap", className)}><span className="text-sm font-medium text-signal">TZS</span> {Math.round(n).toLocaleString("en-US")}</span>
);

/** One card with the figures side by side; they wrap by themselves when an amount needs the room. */
export function Figures({ items }: { items: { label: string; value: ReactNode; sub?: ReactNode }[] }) {
  return (
    <dl className="card flex flex-wrap gap-x-4 gap-y-5 p-4 sm:gap-x-8 sm:p-5">
      {items.map((f) => (
        <div key={f.label} className="grow basis-[40%] lg:basis-36">
          <dt className="text-sm text-signal">{f.label}</dt>
          <dd className="tnum mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{f.value}</dd>
          {f.sub && <dd className="mt-0.5 text-xs text-signal">{f.sub}</dd>}
        </div>
      ))}
    </dl>
  );
}

const TONE = { teal: ["bg-teal", "text-teal-hi"], warn: ["bg-warn", "text-warn"], crit: ["bg-crit", "text-crit"], neutral: ["bg-signal/50", "text-signal"] };
/** A state: a dot and always the word, never the colour alone. */
export const Status = ({ tone, children }: { tone: keyof typeof TONE; children: ReactNode }) => (
  <span className={cx("inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap", TONE[tone][1])}><span aria-hidden="true" className={cx("size-2 shrink-0 rounded-full", TONE[tone][0])} />{children}</span>
);

/** One subject of the settings: what it is on the left, the controls beside it on a wide screen and below it on a narrow one. */
export function Section({ title, sub, action, children }: { title: string; sub?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card className="grid gap-4 *:min-w-0 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
      <div>
        <h2 className="text-lg font-medium">{title}</h2>
        {sub && <p className="mt-0.5 text-sm text-signal">{sub}</p>}
        {action && <div className="mt-3">{action}</div>}
      </div>
      <div>{children}</div>
    </Card>
  );
}
