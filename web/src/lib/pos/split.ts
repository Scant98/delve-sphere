// One bill paid in several ways at once (part Selcom, part cash). Same rules as PayMath.split in the Android app.
import type { PaymentMethod } from "../types.ts";

export interface SplitRow { method: PaymentMethod; amount: number; needsRef: boolean; ref: string; /** Switched off since the amount was typed: the cashier must take it away. */ off?: boolean }

/** `parts` in the order they are recorded: cash last, because only cash can be more than what is left, and that comes back as change. */
export function splitPay(rows: SplitRow[], left: number) {
  const used = rows.filter((r) => r.amount > 0), cash = used.filter((r) => r.method === "cash"), other = used.filter((r) => r.method !== "cash");
  const sum = (l: SplitRow[]) => l.reduce((n, r) => n + r.amount, 0), digital = sum(other), given = sum(used);
  // Cash on top of a bill that is already covered is a mistake, not change.
  const over = digital > left || (digital === left && cash.length > 0), refMissing = other.some((r) => r.needsRef && !r.ref.trim());
  return { parts: [...other, ...cash], given, over, refMissing, change: over ? 0 : Math.max(0, given - left), remaining: Math.max(0, left - given), ready: used.length > 0 && !over && !refMissing && !used.some((r) => r.off) };
}
