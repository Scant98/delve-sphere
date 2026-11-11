// SPEC.md §3 — integer TZS, VAT-inclusive, round half up. Keep identical to Android.
export function vatOf(total: number, ratePercent: number): number {
  if (ratePercent <= 0 || total <= 0) return 0;
  return Math.floor((2 * total * ratePercent + (100 + ratePercent)) / (2 * (100 + ratePercent)));
}
export const formatTzs = (n: number) => `TZS ${Math.round(n).toLocaleString("en-US")}`;
export const METHOD_LABEL: Record<string, string> = {
  cash: "Cash", mpesa: "M-Pesa", tigopesa: "Tigo Pesa / Mixx by Yas",
  airtelmoney: "Airtel Money", halopesa: "HaloPesa", card: "Card",
};
/** Compact labels for badges and tables. */
export const METHOD_SHORT: Record<string, string> = { ...METHOD_LABEL, tigopesa: "Tigo Pesa", airtelmoney: "Airtel" };
