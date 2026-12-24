// DELVE hardware store: types and rules shared by the server, the shop pages and the store admin.

export const CATEGORIES = [
  { slug: "switching", name: "Switching", blurb: "Managed, PoE and desktop switches" },
  { slug: "wifi", name: "Wi-Fi & routing", blurb: "Access points, mesh Wi-Fi and routers" },
  { slug: "cameras", name: "Cameras & recording", blurb: "IP cameras, camera kits and recorders" },
  { slug: "access", name: "Access & alarms", blurb: "Entry systems, locks and alarms" },
  { slug: "cabling", name: "Cabling & fiber", blurb: "Copper, fiber and rack cabinets" },
  { slug: "it-pos", name: "IT & POS equipment", blurb: "Storage, phones, peripherals and tills" },
] as const;
export type CategorySlug = (typeof CATEGORIES)[number]["slug"];
export const categoryName = (slug: string) => CATEGORIES.find((c) => c.slug === slug)?.name ?? slug;

export interface Picture { id: string; url: string; width: number; height: number }
/** `ask`: we do not track the quantity, so an order for it is confirmed by us before the customer pays. */
export type Availability = "in" | "out" | "ask";
export interface Product {
  id: string; model: string; brand: string; category: CategorySlug; description: string;
  price: number | null; availability: Availability; stockLeft: number | null;
  ports: number | null; power: string | null; featured: boolean; pictures: Picture[];
}
/** What only DELVE staff see. */
export interface AdminProduct extends Product { stock: number | null; cost: number | null; supplierNote: string | null; active: boolean; updatedAt: number }

export type BannerSection = "new" | "wide" | "support";
export interface Banner {
  id: string; section: BannerSection; tag: string; title: string; body: string; href: string; cta: string; position: number; active: boolean;
  /** `own`: uploaded for this card (fills it). Otherwise the linked product's picture. */
  picture: (Picture & { own: boolean }) | null;
  productId: string | null;
}

// ---------- orders ----------
export const ORDER_STATUS = {
  review: "Being confirmed",
  awaiting_payment: "Waiting for payment",
  paid: "Payment received",
  preparing: "Being prepared",
  shipped: "On the way",
  out_for_delivery: "Out for delivery",
  ready: "Ready to collect",
  delivered: "Delivered",
  cancelled: "Cancelled",
} as const;
export type OrderStatus = keyof typeof ORDER_STATUS;
export type Fulfilment = "delivery" | "pickup";
export const statusLabel = (s: OrderStatus, f: Fulfilment) => (s === "delivered" && f === "pickup" ? "Collected" : ORDER_STATUS[s]);
/** The steps an order goes through, in order. */
export const orderSteps = (f: Fulfilment): OrderStatus[] => f === "pickup"
  ? ["review", "awaiting_payment", "paid", "preparing", "ready", "delivered"]
  : ["review", "awaiting_payment", "paid", "preparing", "shipped", "out_for_delivery", "delivered"];
export const isPaidStage = (s: OrderStatus) => !["review", "awaiting_payment", "cancelled"].includes(s);

export const PAY_METHODS = { bank: "Bank transfer", mobile: "Mobile money", cash: "Cash", card: "Card", online: "Online payment" } as const;
export type PayMethod = keyof typeof PAY_METHODS;
/** claimed: the customer says they paid. pending: an online payment was started. Only `confirmed` counts as money received. */
export type PaymentStatus = "claimed" | "pending" | "confirmed" | "rejected" | "failed" | "reversed";

export interface OrderItem { productId: string; model: string; brand: string; qty: number; unitPrice: number | null; picture: Picture | null }
export interface OrderEvent { at: number; status: OrderStatus | null; note: string }
export interface OrderPayment { id: string; method: PayMethod; amount: number; reference: string; status: PaymentStatus; at: number }
export interface OrderSummary { invoice: string; status: OrderStatus; fulfilment: Fulfilment; total: number | null; paid: number; createdAt: number; itemCount: number; firstItem: string }
export interface Order extends Omit<OrderSummary, "itemCount" | "firstItem"> {
  subtotal: number | null; deliveryFee: number | null; vatPercent: number; name: string; phone: string; email: string; city: string; address: string; note: string;
  courier: string; courierRef: string; eta: string; items: OrderItem[]; events: OrderEvent[]; payments: OrderPayment[];
}
export interface Tracking { invoice: string; status: OrderStatus; fulfilment: Fulfilment; city: string; courier: string; courierRef: string; eta: string; items: { model: string; brand: string; qty: number }[]; events: OrderEvent[] }
export interface StoreCustomer { id: string; name: string; phone: string; email: string; city: string; address: string }
export interface StoreSettings { sellerName: string; sellerAddress: string; tin: string; whatsapp: string; payInstructions: string; pickupAddress: string; deliveryFee: number | null; vatPercent: number; /** Staff only. */ alertEmail: string }

// ---------- helpers ----------
export const tzs = (n: number) => `TZS ${n.toLocaleString("en-US")}`;
export const summaryOf = (description: string) => description.split("\n")[0].trim();
/** The catalogue writes specifications as "PORT: 4x Gigabit" lines: those become table rows, the rest stays as text. */
export function specsOf(p: Pick<Product, "description" | "ports" | "power">) {
  const rows: [string, string][] = [], text: string[] = [];
  for (const line of p.description.split("\n").slice(1).map((l) => l.trim()).filter(Boolean)) {
    const m = /^([A-Za-z][A-Za-z /&-]{1,24}):\s*(.+)$/.exec(line);
    if (m) rows.push([m[1] === m[1].toUpperCase() && m[1].length > 3 ? m[1][0] + m[1].slice(1).toLowerCase() : m[1], m[2]]);
    else text.push(line);
  }
  if (p.ports) rows.unshift(["Network ports", String(p.ports)]);
  return { rows, text };
}
/** 0746…, 746… and +255746… are one number. Null when it cannot be a phone number. */
export function normalPhone(raw: string): string | null {
  const d = raw.replace(/\D/g, "").replace(/^00/, "");
  const n = d.length === 10 && d.startsWith("0") ? "255" + d.slice(1) : d.length === 9 ? "255" + d : d;
  return n.length >= 10 && n.length <= 15 ? n : null;
}
export const waLink = (number: string, text: string) => `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
export const DEFAULT_WHATSAPP = "255746822307";
