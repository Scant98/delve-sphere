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
  delivery?: DeliverySetup;          // absent = this business does not deliver
  pulse?: { base: number; per: number; spread: number; delays?: KitchenDelay[] };   // Kitchen Pulse, in minutes; absent = off
  connect?: { shop: boolean };       // Connect: guest pages; shop = guests may also order ahead
  confirms?: true;                   // a provider connection reports mobile money (Pay Match)
  relay?: { url: string; v: number }; // the local relay; v changes with every new key
}
export interface DeliveryArea { name: string; fee: number }
/** Someone who carries orders. Not a login. */
export interface Rider { id: string; name: string; phone?: string }
export interface DeliverySetup { areas: DeliveryArea[]; riders: Rider[] }
/** What a takeaway order has when it is brought to the customer. The fee itself is a line of the order. */
export interface Delivery {
  phone: string; area: string; address?: string; dueAt?: number;   // dueAt = when the customer was told to expect it
  lat?: number; lng?: number;        // the customer's place on the map
  riderId?: string; riderName?: string; outAt?: number; doneAt?: number;
}
export interface Place { lat: number; lng: number }
/** Where a rider's phone last said it was. */
export interface RiderPlace extends Place { id: string; accuracy?: number; at: number }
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
  readyAt?: number;                  // when the kitchen finished it
}
export interface Payment { id: string; method: PaymentMethod; amount: number; reference?: string; staffId: string; createdAt: number }
export interface Order {
  id: string; number: number; type: OrderType; tableId?: string; staffId: string; staffName?: string;
  customerName?: string; note?: string; status: OrderStatus; items: OrderItem[]; payments: Payment[];
  subtotal: number; discount: number; discountReason?: string;
  total: number; vat: number; vatRatePercent?: number; paid: number; createdAt: number; updatedAt: number;
  closedAt?: number; receiptNo?: number; voidReason?: string; delivery?: Delivery;
  promise?: Promised;                // when a person told the guest it would be ready
  requests?: PayRequest[];           // asked for and not confirmed; never part of `paid`
}
export interface Promised { from: number; to: number; at: number; by?: string; times: number }
/** One station (a menu category) or, without one, the whole kitchen is behind. */
export interface KitchenDelay { categoryId?: string; minutes: number; until: number; by: string }
// ---------- Connect ----------
/** `kind`: text, or something that happened. `text` then holds the order's number, the order's lines or the reason. */
export interface GuestMessage { id: string; from: "guest" | "staff"; name?: string; kind: "text" | "bill" | "order" | "accepted" | "declined" | "shown" | "help" | "solved" | "happy" | "again"; text: string; at: number; seen: boolean }
export interface GuestDraft { id: string; at: number; items: { id: string; productId: string; name: string; qty: number; unitPrice: number; note?: string }[] }
export interface GuestLinks { shop?: string; tables: { id: string; name: string; zone?: string; path: string }[] }
export interface GuestView {
  now: number; business: { name: string; phone?: string; code: string }; kind: "table" | "shop" | "order"; name?: string; phone?: string; table?: string;
  order?: { number: number; status: OrderStatus; step: "open" | "cooking" | "ready" | "served"; items: { name: string; qty: number; unitPrice: number }[]; discount: number; total: number; paid: number; promise?: { from: number; to: number } };
  issue?: GuestIssue; draft?: GuestDraft; messages: GuestMessage[]; menu: { categories: { id: string; name: string }[]; products: { id: string; categoryId: string; name: string; price: number; available: boolean; picture?: string }[] };
}
export interface ChatThread {
  id: string; kind: "table" | "shop" | "order" | "staff"; table?: string; tableId?: string; name?: string; phone?: string; orderId?: string; orderNumber?: number; orderStatus?: OrderStatus;
  unread: number; last?: GuestMessage; draft?: GuestDraft; open: boolean;
}
// ---------- Service Desk ----------
export const ISSUE_KINDS = ["cold", "late", "wrong", "missing", "bill", "other"] as const;
export const FIXES = ["remade", "brought", "discount", "explained", "other"] as const;
export type IssueStatus = "open" | "working" | "solved" | "closed";   // working = answered; solved = waiting for the guest's word; closed = done
export interface GuestIssue { id: string; kind: (typeof ISSUE_KINDS)[number]; status: IssueStatus; owner?: string }
export interface Issue {
  id: string; kind: (typeof ISSUE_KINDS)[number]; item?: string; text?: string; status: IssueStatus; lang: "en" | "sw"; thread?: string; table?: string; tableId?: string; orderId?: string; orderNumber?: number;
  owner?: { id: string; name: string }; by?: string;   // by = the member of staff who wrote it down; absent = the guest did
  at: number; answeredAt?: number; solvedAt?: number; solver?: string; happy: boolean; reopened: number; fix?: (typeof FIXES)[number]; note?: string; again: number;   // again = the same problem in the seven days before
}
export interface DeskView { open: Issue[]; done: Issue[] }
export interface DeskReport {
  total: number; open: number; happy: number; reopened: number; answer?: number; solve?: number;   // minutes, the middle one
  kinds: { name: (typeof ISSUE_KINDS)[number]; count: number }[]; dishes: { name: string; count: number }[]; people: { name: string; count: number; minutes: number }[];
}
export interface ChatView { threads: ChatThread[]; unread: number }
export interface PulseReport {
  promised: number; kept: number; late: number; moved: number;   // today, for orders whose food is finished; moved = the time was changed at least once
  finished: number; enough: number; typical?: number; measured?: { base: number; per: number; spread: number }; standard: { base: number; per: number; spread: number };
}
export interface PayRequest { id: string; method: PaymentMethod; amount: number; staffId: string; createdAt: number }
/** Money a provider reported. `waiting` = on no bill yet. `repeats` = how often the same report came again. */
export interface MoneyIn {
  id: string; method: PaymentMethod; reference: string; amount: number; account?: string; payer?: string; at: number; repeats: number;
  status: "waiting" | "matched" | "dismissed"; orderId?: string; orderNumber?: number; note?: string;
}
export interface MoneyView { waiting: MoneyIn[]; today: MoneyIn[]; asked: { count: number; amount: number }; repeats: number }
export interface Receipt {
  business: { name: string; tin?: string; vrn?: string; address?: string; phone?: string; receiptFooter?: string };
  receiptNo: number; number: number; issuedAt: number; tableName?: string; staffName: string;
  lines: { name: string; qty: number; unitPrice: number; lineTotal: number }[];
  subtotal: number; discount: number; discountReason?: string;
  total: number; vat: number; net: number; vatRatePercent: number; payments: Payment[]; change: number;
}
export type Entity = "order" | "product" | "category" | "table" | "staff" | "business" | "money" | "chat" | "issue";
export type OrderAction =
  | "created" | "items_added" | "item_updated" | "sent" | "item_status" | "billing" | "discount" | "payment" | "paid" | "voided" | "delivery" | "promised" | "payment_asked" | "payment_cancelled";
export interface ChangeEvent {
  seq: number; type: `${Entity}.upserted` | `${Entity}.deleted`; entity: Entity; id: string;
  action?: OrderAction; data: unknown | null; at: number;
}
export interface Snapshot {
  seq: number; serverTime: number; business: Business; staff: Staff[]; categories: Category[];
  products: Product[]; tables: Table[]; orders: Order[];
  relay?: RelayPass;
}
/** Lets this person's device use the café's local relay, also while the internet is down. */
export interface RelayPass { url: string; v: number; token: string }
export interface ApiError { error: string; message: string }
