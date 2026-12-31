import type { Business, Category, PaymentMethod, PayMethod, Product, Staff, Table } from "../lib/types.ts";
import { standardMethods } from "../lib/pay-methods.ts";
import { VERTICALS } from "./verticals.ts";
import { bool } from "./db.ts";

type R = Record<string, unknown>;
const opt = <T>(v: unknown): T | undefined => (v === null || v === undefined ? undefined : (v as T));

/** businesses.paymentMethods: the full list once it has been edited. Before that NULL (all standard ones on) or an array of the ids that are on. */
export function readMethods(raw: unknown): PayMethod[] {
  let saved: unknown = null;
  try { saved = typeof raw === "string" ? JSON.parse(raw) : null; } catch { /* the standard ones */ }
  if (!Array.isArray(saved) || !saved.length) return standardMethods();
  if (typeof saved[0] === "object") return saved as PayMethod[];
  const ids: unknown[] = saved, list = standardMethods((id) => ids.includes(id));
  return list.some((m) => m.on) ? list : standardMethods();
}
export const enabledMethods = (raw: unknown): PaymentMethod[] => readMethods(raw).filter((m) => m.on && !m.removed).map((m) => m.id);

export const toBusiness = (r: R): Business => ({
  id: r.id as string, code: r.code as string, name: r.name as string, vertical: r.vertical as Business["vertical"],
  currency: "TZS", timezone: "Africa/Dar_es_Salaam", vatRatePercent: r.vatRatePercent as number,
  tin: opt(r.tin), vrn: opt(r.vrn), address: opt(r.address), phone: opt(r.phone), receiptFooter: opt(r.receiptFooter),
  modules: VERTICALS[r.vertical as Business["vertical"]].modules.filter((m) => r.kitchenScreen !== 0 || m !== "kitchen"),
  paymentMethods: enabledMethods(r.paymentMethods), payMethods: readMethods(r.paymentMethods),
  kitchenScreen: r.kitchenScreen !== 0,
});
export const toStaff = (row: object): Staff => {
  const r = row as R;
  return { id: r.id as string, name: r.name as string, username: r.username as string, role: r.role as Staff["role"], active: bool(r.active) };
};
export const toCategory = (r: R): Category => ({ id: r.id as string, name: r.name as string, sort: r.sort as number });
export const toProduct = (r: R): Product => ({
  id: r.id as string, categoryId: r.categoryId as string, name: r.name as string, price: r.price as number,
  available: bool(r.available), needsPrep: bool(r.needsPrep),
});
export const toTable = (r: R): Table => ({ id: r.id as string, name: r.name as string, seats: r.seats as number, zone: opt(r.zone), active: bool(r.active) });
export { opt };
