import { PAYMENT_METHODS, type Business, type Category, type DeliverySetup, type FloorMark, type PaymentMethod, type Product, type Staff, type Table } from "../lib/types.ts";
import { VERTICALS } from "./verticals.ts";
import { bool } from "./db.ts";

type R = Record<string, unknown>;
const opt = <T>(v: unknown): T | undefined => (v === null || v === undefined ? undefined : (v as T));

/** Stored JSON array (NULL/invalid/empty = all), always returned in canonical order. */
export function enabledMethods(raw: unknown): PaymentMethod[] {
  let on: unknown = null;
  try { on = typeof raw === "string" ? JSON.parse(raw) : null; } catch { /* treat as all */ }
  const list = Array.isArray(on) ? PAYMENT_METHODS.filter((m) => on.includes(m)) : [];
  return list.length ? list : [...PAYMENT_METHODS];
}

export const toBusiness = (r: R): Business => ({
  id: r.id as string, code: r.code as string, name: r.name as string, vertical: r.vertical as Business["vertical"],
  currency: "TZS", timezone: "Africa/Dar_es_Salaam", vatRatePercent: r.vatRatePercent as number,
  tin: opt(r.tin), vrn: opt(r.vrn), address: opt(r.address), phone: opt(r.phone), receiptFooter: opt(r.receiptFooter),
  modules: VERTICALS[r.vertical as Business["vertical"]].modules,
  paymentMethods: enabledMethods(r.paymentMethods),
  floor: typeof r.floorMarks === "string" ? JSON.parse(r.floorMarks) as FloorMark[] : undefined,
  delivery: typeof r.delivery === "string" ? JSON.parse(r.delivery) as DeliverySetup : undefined,
  pulse: typeof r.pulse === "string" ? { ...JSON.parse(r.pulse), ...(typeof r.kitchenDelays === "string" ? { delays: JSON.parse(r.kitchenDelays) } : {}) } : undefined,
  connect: typeof r.connect === "string" ? { shop: !!JSON.parse(r.connect).shop } : undefined,
  confirms: r.payKey ? true : undefined,
  relay: typeof r.relay === "string" ? (({ url, v }: { url: string; v: number }) => ({ url, v }))(JSON.parse(r.relay)) : undefined,
});
export const toStaff = (row: object): Staff => {
  const r = row as R;
  return { id: r.id as string, name: r.name as string, username: r.username as string, role: r.role as Staff["role"], active: bool(r.active) };
};
export const toCategory = (r: R): Category => ({ id: r.id as string, name: r.name as string, sort: r.sort as number });
export const toProduct = (r: R): Product => ({
  id: r.id as string, categoryId: r.categoryId as string, name: r.name as string, price: r.price as number,
  available: bool(r.available), needsPrep: bool(r.needsPrep), picture: opt(r.picture),
});
export const toTable = (r: R): Table => ({
  id: r.id as string, name: r.name as string, seats: r.seats as number, zone: opt(r.zone), active: bool(r.active),
  x: opt(r.posX), y: opt(r.posY), rotation: (r.rotation || undefined) as Table["rotation"], shape: opt(r.shape),
});
export { opt };
