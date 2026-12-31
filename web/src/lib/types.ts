// Mirrors SPEC.md §4. Shared by server and UI. Do not diverge from the spec.
export type Vertical = "restaurant" | "retail";
export type Module = "waiter" | "counter" | "kitchen";
export type Role = "owner" | "manager" | "accountant" | "cashier" | "waiter" | "kitchen";
/** Roles that use the web back-office (SPEC §4). The accountant sees the books, HR and reports, not the till. */
export const BACK_OFFICE: Role[] = ["owner", "manager", "accountant"];
export type OrderType = "dine_in" | "takeaway" | "counter";
export type OrderStatus = "open" | "billing" | "paid" | "void";
export type ItemStatus = "draft" | "new" | "preparing" | "ready" | "served";
export const PAYMENT_METHODS = ["cash", "mpesa", "tigopesa", "airtelmoney", "halopesa", "card"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export interface Business {
  id: string; code: string; name: string; vertical: Vertical; currency: "TZS";
  timezone: "Africa/Dar_es_Salaam"; vatRatePercent: number;
  tin?: string; vrn?: string; address?: string; phone?: string; receiptFooter?: string;
  modules: Module[];
  floor?: FloorMark[];               // landmarks of the floor plan; absent = none were ever drawn
  paymentMethods: PaymentMethod[];   // enabled channels, display order; never empty
}
export interface Staff { id: string; name: string; username: string; role: Role; active: boolean }
export interface Category { id: string; name: string; sort: number }
export interface Product { id: string; categoryId: string; name: string; price: number; available: boolean; needsPrep: boolean; picture?: string }
export const MARK_KINDS = ["counter", "bar", "kitchen", "entrance", "restroom"] as const;
export type MarkKind = (typeof MARK_KINDS)[number];
/** Something fixed in the room that helps people find their way. x and y are its middle, all in cm. It has nothing to do with orders. */
export interface FloorMark { id: string; kind: MarkKind; zone?: string; x: number; y: number; w: number; h: number }
export type TableShape = "round" | "square" | "rect";
export interface Table {
  id: string; name: string; seats: number; zone?: string; active: boolean;
  x?: number; y?: number;            // floor plan: middle of the table, cm from the zone's top left; absent = never placed
  rotation?: 0 | 90 | 180 | 270;     // absent = 0
  shape?: TableShape;                // absent = follows the seats
}
export interface OrderItem {
  id: string; productId: string; name: string; unitPrice: number; qty: number; note?: string;
  status: ItemStatus; voided: boolean; sentAt?: number;
}
export interface Payment { id: string; method: PaymentMethod; amount: number; reference?: string; staffId: string; createdAt: number }
export interface Order {
  id: string; number: number; type: OrderType; tableId?: string; staffId: string; staffName?: string;
  customerName?: string; note?: string; status: OrderStatus; items: OrderItem[]; payments: Payment[];
  subtotal: number; discount: number; discountReason?: string;
  total: number; vat: number; vatRatePercent?: number; paid: number; createdAt: number; updatedAt: number;
  closedAt?: number; receiptNo?: number; voidReason?: string;
}
export interface Receipt {
  business: { name: string; tin?: string; vrn?: string; address?: string; phone?: string; receiptFooter?: string };
  receiptNo: number; number: number; issuedAt: number; tableName?: string; staffName: string;
  lines: { name: string; qty: number; unitPrice: number; lineTotal: number }[];
  subtotal: number; discount: number; discountReason?: string;
  total: number; vat: number; net: number; vatRatePercent: number; payments: Payment[]; change: number;
}
export type Entity = "order" | "product" | "category" | "table" | "staff" | "business";
export type OrderAction =
  | "created" | "items_added" | "item_updated" | "sent" | "item_status" | "billing" | "discount" | "payment" | "paid" | "voided";
export interface ChangeEvent {
  seq: number; type: `${Entity}.upserted` | `${Entity}.deleted`; entity: Entity; id: string;
  action?: OrderAction; data: unknown | null; at: number;
}
export interface Snapshot {
  seq: number; serverTime: number; business: Business; staff: Staff[]; categories: Category[];
  products: Product[]; tables: Table[]; orders: Order[];
}
export interface ApiError { error: string; message: string }
