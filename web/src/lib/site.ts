// Public website map: one place for the header menus, footer, "explore more" cards and the SITE_ONLY allow-list (proxy.ts).

export interface SiteLink { href: string; title: string; blurb: string; icon: string; img: string }

// Glyph paths (components/site/parts.tsx GLYPH), repeated here so this module stays free of React.
const I = {
  waiter: "M4 9h16M6 9v10M18 9v10M3 9l1-4h16l1 4",
  counter: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  kitchen: "M6 3v8a3 3 0 0 0 3 3v7M9 3v6M12 3v8a3 3 0 0 1-3 3M18 3c-2 2-3 5-3 8h3v10",
  live: "M3 12h4l3-8 4 16 3-8h4",
  books: "M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3",
  stock: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  restaurant: "M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 3c-2 1.5-3 4-3 7h3v11",
  shop: "M4 9l1-5h14l1 5M4 9h16v11H4zM4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0A2.7 2.7 0 0 0 20 9M10 20v-5h4v5",
  pay: "M3 7h18v10H3zM3 11h18M7 15h3",
  trust: "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6zM8.5 12l2.5 2.5 4.5-5",
  flow: "M4 6h6v5H4zM14 13h6v5h-6zM10 8.5h4a3 3 0 0 1 3 3V13",
  offline: "M2 8.8a15 15 0 0 1 20 0M5 12.9a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0M12 20h.01",
  code: "M8 8l-5 4 5 4M16 8l5 4-5 4M13.5 5l-3 14",
};

export const PRODUCTS: SiteLink[] = [
  { href: "/products/waiter-app", title: "Waiter app", blurb: "Orders at the table, sent to the kitchen in a tap.", icon: I.waiter, img: "/site/waiter-cart.webp" },
  { href: "/products/counter", title: "Counter", blurb: "Quick sales, split payments, change and receipts.", icon: I.counter, img: "/site/pay-cash-change.webp" },
  { href: "/products/kitchen-board", title: "Kitchen board", blurb: "New, preparing, ready, with a beep for each ticket.", icon: I.kitchen, img: "/site/kitchen-new-ticket.webp" },
  { href: "/products/back-office", title: "Back office", blurb: "Live takings, orders, reports, menu and staff.", icon: I.live, img: "/site/bo-live.webp" },
  { href: "/products/books", title: "Books and tax", blurb: "Statements, journal, money, VAT and month end.", icon: I.books, img: "/site/bo-statements.webp" },
  { href: "/products/stock-and-payroll", title: "Stock, suppliers and pay", blurb: "Bills, stock counts, payroll and equipment.", icon: I.stock, img: "/site/bo-stock.webp" },
];

export const SOLUTIONS: SiteLink[] = [
  { href: "/restaurants", title: "Restaurants and cafés", blurb: "Waiters, kitchen and counter working as one.", icon: I.restaurant, img: "/site/restaurant-floor.webp" },
  { href: "/shops", title: "Shops and dukas", blurb: "A fast counter and books, nothing you don't need.", icon: I.shop, img: "/site/shop-counter.webp" },
  { href: "/payments", title: "Payments", blurb: "Cash, mobile money and card, split any way.", icon: I.pay, img: "/site/pay-mpesa-split.webp" },
  { href: "/trust", title: "Security and reliability", blurb: "Offline, PINs, roles and a record of every change.", icon: I.trust, img: "/site/roles.webp" },
];

export const PLATFORM: SiteLink[] = [
  { href: "/how-it-works", title: "How it works", blurb: "Follow one order from the table to the books.", icon: I.flow, img: "/site/bo-live.webp" },
  { href: "/offline", title: "Works offline", blurb: "Keeps selling when the internet drops, then syncs.", icon: I.offline, img: "/site/offline-synced.webp" },
  { href: "/developers", title: "Developers", blurb: "A JSON API, live events and signed webhooks.", icon: I.code, img: "/site/bo-orders.webp" },
];

/** Paths served when SITE_ONLY=1 (the public website preview). */
export const SITE_PATHS = ["/", ...PRODUCTS.map((p) => p.href), ...SOLUTIONS.map((s) => s.href), ...PLATFORM.map((p) => p.href)];
