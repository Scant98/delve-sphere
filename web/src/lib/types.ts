// Mirrors SPEC.md §4. Shared by server and UI. Do not diverge from the spec.
export type Vertical = "restaurant" | "retail";
export type Module = "waiter" | "counter" | "kitchen";
export type Role = "owner" | "manager" | "accountant" | "cashier" | "waiter" | "kitchen";
/** Roles that use the web back-office (SPEC §4). The accountant sees the books, HR and reports, not the till. */
export const BACK_OFFICE: Role[] = ["owner", "manager", "accountant"];
export type OrderType = "dine_in" | "takeaway" | "counter";
export type OrderStatus = "open" | "billing" | "paid" | "void";
export type ItemStatus = "draft" | "new" | "preparing" | "ready" | "served";
/** The standard methods every business starts with. A business can rename them, switch them off and add its own (SPEC §3). */
export const PAYMENT_METHODS = ["cash", "mpesa", "tigopesa", "airtelmoney", "halopesa", "card"] as const;
/** A standard id, or the uuid of a method the business added. */
export type PaymentMethod = string;
export interface PayMethod {
  id: PaymentMethod;
  name?: string;       // what the business calls it; absent = the standard name, in the reader's language
  needsRef: boolean;   // the till asks for a transaction id; never for cash
  on: boolean;         // offered at the till
  removed?: boolean;   // gone from the settings, kept so that past payments keep their name
}

export interface Business {
  id: string; code: string; name: string; vertical: Vertical; currency: "TZS";
  timezone: "Africa/Dar_es_Salaam"; vatRatePercent: number;
  tin?: string; vrn?: string; address?: string; phone?: string; receiptFooter?: string;
  modules: Module[];
  paymentMethods: PaymentMethod[];   // enabled channels, display order; never empty
  payMethods?: PayMethod[];          // every method with its name and rules, removed ones too; absent in a cache from before 0.5
  kitchenScreen: boolean;            // false: the kitchen bell replaces the kitchen screen; the waiter marks food served (owner only)
}
export interface Staff { id: string; name: string; username: string; role: Role; active: boolean }
/** A box on the sign-in page of a shared device: waiters, cashiers and kitchen staff. */
export type Mate = Pick<Staff, "name" | "username" | "role">;
export interface Category { id: string; name: string; sort: number }
export interface Product { id: string; categoryId: string; name: string; price: number; available: boolean; needsPrep: boolean }
export interface Table { id: string; name: string; seats: number; zone?: string; active: boolean }
export interface OrderItem {
  id: string; productId: string | null; name: string; unitPrice: number; qty: number; note?: string;   // productId null: a line typed at the till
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
  receiptNo: number; number: number; issuedAt: number; type: OrderType; tableName?: string; customerName?: string; staffName: string;
  lines: { name: string; qty: number; unitPrice: number; lineTotal: number; note?: string }[];
  subtotal: number; discount: number; discountReason?: string;
  total: number; vat: number; net: number; vatRatePercent: number; payments: (Payment & { methodName: string })[]; change: number;
}
export type Entity = "order" | "product" | "category" | "table" | "staff" | "business" | "print" | "printer" | "shift";
export type OrderAction =
  | "created" | "items_added" | "item_updated" | "sent" | "item_status" | "billing" | "discount" | "payment" | "paid" | "voided";
export interface ChangeEvent {
  seq: number; type: `${Entity}.upserted` | `${Entity}.deleted`; entity: Entity; id: string;
  action?: OrderAction | "asked" | "taken" | "queued"; data: unknown | null; at: number;
}
/** Someone tapped Print where no printer can be reached (an iPad). The Android device beside the printers takes it ([device]), and says when it is safely in its queue. */
export interface PrintAsk { id: string; orderId: string; kind: "order" | "receipt"; staffId: string; at: number; device?: string; queued?: boolean }
export type PrintKind = PrintAsk["kind"];
/** One line of the owner's corrections: what a paid bill said before and after, who changed it and why. Never edited or deleted. */
export interface Correction {
  id: string; at: number; staffId: string; staffName: string; orderId: string; number: number; receiptNo?: number; day: string;
  kind: "payments" | "cancel"; reason: string; total: number; /** Given back in cash before the correction. */ change?: number;
  before: Payment[]; after: Payment[];
  /** What was asked, so that the same id is never answered for something else. */ ask: string;
}
/** One day on the owner's sales correction page. `byMethod` and `gross` are those of the report. */
export interface CorrectionsDay { day: string; orders: Order[]; gross: number; byMethod: Record<string, number>; unfinished: Record<string, number>; log: Correction[] }
export interface Snapshot {
  seq: number; serverTime: number; business: Business; staff: Staff[]; categories: Category[];
  products: Product[]; tables: Table[]; orders: Order[];
  printer: PrintKind[];   // what an Android device prints when the others ask for it
  team: Mate[];           // the boxes of the sign-in page on this device
  waiting: ShiftAsk[];    // waiters who finished and wait for the cashier to confirm
}
export interface ApiError { error: string; message: string }

/** A waiter's finished shift that waits for the cashier. All that the change stream says about it: the figures come from GET /shift. */
export interface ShiftAsk { id: string; staffId: string }
/** Bills and money since this person's last closing. Change given back is already off the cash. */
export interface ShiftFigures { /** First bill or payment counted. */ since?: number; sales: number; total: number; byMethod: Record<string, number> }
export interface ShiftClose extends ShiftFigures {
  id: string; kind: "waiter" | "cashier"; status: "waiting" | "confirmed" | "returned" | "closed"; staffId: string; staffName: string; at: number;
  /** Waiter: who confirmed it or sent it back, and why. */ byName?: string; byAt?: number; reply?: string;
  /** Cashier: cash in the drawer at the start, what was counted for each method, cash left for the next one. */
  float?: number; counted?: Record<string, number>; left?: number; note?: string;
  /** Counted less expected, all methods together: below zero is missing. */ difference?: number;
  /** The same for each method that did not agree: cash missing and M-Pesa over must not cancel out unseen. */ off?: Record<string, number>;
}
export interface ShiftView extends ShiftFigures {
  kind: "waiter" | "cashier";
  /** The waiter's bills that are not finished: they hold up the closing. */
  open: { id: string; number: number; type: OrderType; tableName?: string; total: number; status: OrderStatus }[];
  /** Cashier: waiters to confirm, oldest first. */ waiting: ShiftClose[];
  /** Cash the last cashier left in the drawer. */ float: number;
  /** This person's last closing. */ last?: ShiftClose;
}
/** One day for the cashier: the same figures as the back office's Reports. */
export interface TillReport {
  day: string; orders: number; gross: number; vat: number; discounts: number;
  byMethod: Record<string, number>; payments: Record<string, number>; unfinished: Record<string, number>;
  topProducts: { productId: string | null; name: string; qty: number; amount: number }[];
  byStaff: { staffId: string; name: string; orders: number; gross: number }[];
  cancelled: { orders: number; total: number };
  /** Bills open now, whatever the day. */ open: { orders: number; total: number };
  closes: ShiftClose[];
}
