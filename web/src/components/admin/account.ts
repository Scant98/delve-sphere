// What a business's account looks like to DELVE staff: is the system on, and until when is it paid.
import { eatDate, eatDateToMs, fmtTime } from "@/lib/client";
import type { PaymentMethod, PayMethod, Vertical } from "@/lib/types";

const DAY = 86_400_000;
const SOON = 7 * DAY;

export interface Business {
  id: string; code: string; name: string; vertical: Vertical; mode: "demo" | "live"; suspended: boolean;
  status: "active" | "grace" | "suspended" | "expired"; blocked: boolean; expiresAt: number | null; graceUntil: number | null;
  createdAt: number; staff: number; online: number; lastActivityAt?: number;
}
export interface Overview { unavailable: string[]; serverTime: number; totals: { businesses: number; suspended: number; staff: number; online: number }; businesses: Business[] }
export interface StaffRow { id: string; name: string; username: string; role: string; active: boolean; lastSeenAt?: number; online: boolean }
export interface Payment { id: string; at: number; amount: number; paidUntil: number; note: string }
export interface Detail {
  serverTime: number;
  activationPending: boolean; staff: StaffRow[]; payments: Payment[];
  business: Business & { tin?: string; phone?: string; address?: string; vatRatePercent: number; paymentMethods: PaymentMethod[]; payMethods: PayMethod[] };
}
export interface Handoff { appUrl: string; serverUrl: string; businessCode: string; username: string; credential: string; expiresAt: number }

const dayf = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Dar_es_Salaam", day: "numeric", month: "short", year: "numeric" });
export const fmtDay = (ms: number) => dayf.format(ms);
/** The server keeps the moment access ends. People think in the last paid day, so a date covers that whole day. */
export const lastPaidDay = (expiresAt: number) => eatDate(expiresAt - 1);
export const endOfDay = (date: string) => eatDateToMs(date) + DAY;
export const paidUntil = (b: Pick<Business, "expiresAt">) => (b.expiresAt === null ? "No end date" : fmtDay(b.expiresAt - 1));

/** The date has run out for good: switching the business on again needs a new one. */
export const lapsed = (b: Business, now: number) => b.graceUntil !== null && now >= b.graceUntil;

export type Group = "due" | "active" | "off";
export function standing(b: Business, now: number): { group: Group; label: string; tone: "teal" | "warn" | "crit"; rank: number; text: string } {
  if (b.status === "suspended") return { group: "off", label: "Shut down", tone: "crit", rank: 4, text: "You shut this business down. Nobody there can sign in or sell. Their data is kept." };
  if (b.status === "expired") return { group: "off", label: "Shut down, not paid", tone: "crit", rank: 0, text: `Paid until ${paidUntil(b)}. No payment was recorded, so the system stopped by itself on ${fmtDay(b.graceUntil!)}. Their data is kept.` };
  if (b.status === "grace") return { group: "due", label: "Payment due", tone: "warn", rank: 1, text: `Paid until ${paidUntil(b)}. Without a payment the system stops by itself on ${fmtDay(b.graceUntil!)} at ${fmtTime(b.graceUntil!)}.` };
  if (b.expiresAt === null) return { group: "active", label: "On", tone: "teal", rank: 3, text: "The system is working. There is no end date, so it never stops by itself." };
  const stops = `If no payment is recorded, the system stops by itself on ${fmtDay(b.graceUntil!)} at ${fmtTime(b.graceUntil!)}.`;
  return b.expiresAt - now < SOON
    ? { group: "due", label: "Due soon", tone: "warn", rank: 2, text: `The system is working. Paid until ${paidUntil(b)}. ${stops}` }
    : { group: "active", label: "On", tone: "teal", rank: 3, text: `The system is working. Paid until ${paidUntil(b)}. ${stops}` };
}

/** "2026-01-31" plus one month is "2026-02-28", and month ends stay month ends. */
export function addMonths(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  const length = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
  const t = new Date(Date.UTC(y, m - 1 + n, 1)), last = length(t.getUTCFullYear(), t.getUTCMonth() + 1);
  t.setUTCDate(d === length(y, m) ? last : Math.min(d, last));
  return t.toISOString().slice(0, 10);
}
/** A new period follows the last one while the system still works; after a stop it starts today. */
export const periodStart = (b: Business, now: number) => (b.expiresAt === null || lapsed(b, now) ? eatDate(now) : lastPaidDay(b.expiresAt));
