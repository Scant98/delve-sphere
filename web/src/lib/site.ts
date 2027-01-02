// Public website map: one place for the header, the footer, the old addresses (next.config.ts) and the SITE_ONLY allow-list (proxy.ts).

/** The POS website is three pages, plus one for developers. Each fact lives on one of them. */
export const PAGES = [
  { href: "/software", title: "Overview" },
  { href: "/software/selling", title: "Selling" },
  { href: "/software/back-office", title: "Back office and books" },
];

/** Addresses of the pages that were merged on 2026-12-24, and the section each one became. */
export const MOVED: Record<string, string> = {
  "/how-it-works": "/software#order",
  "/restaurants": "/software#businesses",
  "/shops": "/software#businesses",
  "/trust": "/software#people",
  "/offline": "/software/selling#offline",
  "/payments": "/software/selling#payments",
  "/products/waiter-app": "/software/selling#tables",
  "/products/kitchen-board": "/software/selling#kitchen",
  "/products/counter": "/software/selling#counter",
  "/products/back-office": "/software/back-office",
  "/products/books": "/software/back-office#books",
  "/products/stock-and-payroll": "/software/back-office#people",
};

/** Paths served when SITE_ONLY=1 (the public website preview). */
export const SITE_PATHS = ["/", "/hardware", "/hardware/search", "/hardware/compare", "/developers", ...PAGES.map((p) => p.href)];

/** The hardware catalogue can be browsed on the preview. Accounts, cart and orders cannot: its disk is wiped between visits. */
export const isCataloguePage = (path: string) => /^\/hardware\/[cp]\/[\w-]+$/.test(path);

/** A branch on Vercel, for looking at work before it goes live: the whole app, with demo businesses on a temporary disk. Never the website itself, and never a server of our own. */
export const previewing = () => process.env.VERCEL_ENV === "preview";
/** The public website alone, with the POS switched off: SITE_ONLY=1, but not on a preview. */
export const siteOnly = () => process.env.SITE_ONLY === "1" && !previewing();
