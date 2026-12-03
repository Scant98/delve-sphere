// Copy for the product and business pages. Every claim must stay true to what is built (SPEC.md): no fiscal receipts, payments
// recorded not processed, back office in English only, no multi-branch, no customer names or made-up statistics.
import { GLYPH } from "@/components/site/parts";
import type { TopicPage } from "@/components/site/topic-page";
import { PLATFORM, PRODUCTS, SOLUTIONS } from "@/lib/site";

const others = (href: string) => [...PRODUCTS, ...SOLUTIONS, ...PLATFORM].filter((p) => p.href !== href).slice(0, 6);
const ICON = {
  pin: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2",
  devices: "M4 5h11v10H4zM2 19h15M17 9h5v11h-5zM19 17h1",
  live: GLYPH.live,
  bell: "M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0",
  note: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
  split: "M4 12h6M14 6h6M14 18h6M10 12l4-6M10 12l4 6",
  receipt: GLYPH.receipt,
  books: GLYPH.statements,
  scale: "M12 4v16M5 8h14M7 8l-3 7h6zM17 8l-3 7h6z",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  wifi: "M2 8.8a15 15 0 0 1 20 0M5 12.9a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0M12 20h.01",
  history: "M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
};

export const PAGES: Record<string, TopicPage> = {
  "waiter-app": {
    hero: { scene: "kitchen", eyebrow: "Products · Waiter app", title: "Take orders at the table, not at the till",
      body: "Waiters see the whole floor on their phone, build each order with notes and send it to the kitchen in one tap. It keeps working when the internet drops." },
    steps: { title: "From the table to the kitchen", items: [
      { title: "See every table at a glance", body: "Free, occupied and billing, grouped by zone, and kept up to date as other waiters and the counter work.", img: "/site/waiter-floor-live.webp", alt: "Waiter app floor plan with free, occupied and billing tables" },
      { title: "Build the order, with notes", body: "Add dishes, change quantities and add a note like “no pili pili” before anything is sent.", img: "/site/waiter-note.webp", alt: "Order for table T3 with a note on the chips" },
      { title: "Send it in one tap", body: "Dishes go to the kitchen board straight away. Drinks and packaged goods that need no cooking skip the kitchen.", img: "/site/waiter-cart.webp", alt: "Order ready to send to the kitchen" },
      { title: "Know the moment it's ready", body: "When the kitchen marks a dish ready, the waiter's phone shows it at once.", img: "/site/waiter-ready-badge.webp", alt: "Order showing an item ready to serve" },
    ] },
    rows: { title: "Built for a busy floor", items: [
      { title: "Ask for the bill from the table", body: "When guests are done, the waiter requests the bill. The table turns to billing, so the cashier knows exactly who to take payment from.", img: "/site/waiter-billing.webp", alt: "Floor plan with table T3 in billing" },
      { title: "Keeps working offline", body: "Orders are saved on the phone first and sent when the network returns, in the order they were made.", points: ["A badge shows what is still waiting", "Syncs by itself when the connection returns", "An order sent twice is only recorded once"], img: "/site/offline-pending.webp", alt: "Waiter app marked offline with an order waiting to sync" },
      { title: "In Swahili or English", body: "Each phone runs in the language its user knows best, from the sign-in screen to the receipt.", img: "/site/swahili-offline.webp", alt: "Waiter app in Swahili" },
    ] },
    triplet: { title: "One app, every waiter", items: [
      { icon: ICON.pin, title: "A PIN for each person", body: "Every waiter signs in as themselves, so every order has a name on it." },
      { icon: ICON.devices, title: "Phones and tablets", body: "Works one-handed on an Android phone and on a 7–10 inch tablet." },
      { icon: ICON.live, title: "Live everywhere", body: "What a waiter sends appears on the kitchen board, the counter and the back office." },
    ] },
    faq: [
      ["Does it need special hardware?", "No. The waiter app runs on Android phones and tablets. Each person signs in with the business code, their username and their PIN."],
      ["What happens if the internet drops mid-order?", "The order is saved on the phone and sent as soon as the connection returns. The app shows what is still waiting to go."],
      ["Can a waiter cancel a dish after sending it?", "Sent items are locked. Only a manager or owner can void a sent item, so nothing disappears quietly."],
      ["Can two groups share a table?", "Yes. A table can have more than one open order, each with its own bill."],
    ],
    more: { title: "The rest of the platform", items: others("/products/waiter-app") },
  },

  counter: {
    hero: { scene: "counter", eyebrow: "Products · Counter", title: "A fast counter for every sale",
      body: "Ring up quick sales, take payment for table orders, split a bill across cash and mobile money, and hand over the right change." },
    steps: { title: "Every sale in a few taps", items: [
      { title: "Quick sales", body: "Search or pick from categories, change quantities and charge. Takeaway works the same way.", img: "/site/counter-quick-sale.webp", alt: "Counter building a quick sale" },
      { title: "Take any payment, or several", body: "Cash, M-Pesa, Tigo Pesa, Airtel Money, HaloPesa or card, with the transaction reference for mobile money.", img: "/site/pay-mpesa-ref.webp", alt: "Pay sheet asking for the M-Pesa transaction reference" },
      { title: "Change worked out for you", body: "Type what the customer handed over or tap a note, and the change shows straight away.", img: "/site/pay-cash-change.webp", alt: "Cash payment showing TZS 2,500 change" },
      { title: "A receipt in a tap", body: "Share the receipt from the phone, or print it from the back office.", img: "/site/receipt.webp", alt: "Receipt for a sale paid partly by M-Pesa and partly in cash" },
    ] },
    rows: { title: "The details that save time at the till", items: [
      { title: "Discounts, done properly", body: "Cashiers, managers and owners can take an amount or a percentage off the bill and note why. The discount shows on the receipt and in the reports.", img: "/site/discount-dialog.webp", alt: "Discount dialog with 10% chosen and a reason" },
      { title: "The day at a glance", body: "The Today tab shows the day's paid orders and how each was paid. Share a summary of the takings with the owner in one tap.", img: "/site/day-summary.webp", alt: "Counter Today tab with a share summary button" },
      { title: "Mistakes are voided, not deleted", body: "A manager or owner can cancel a wrong order. It stays on the record, marked voided.", img: "/site/manager-void.webp", alt: "Manager viewing an order with a cancel option" },
    ] },
    triplet: { title: "Paid in full, every time", items: [
      { icon: ICON.split, title: "Split any bill", body: "Take part by M-Pesa and the rest in cash, or any mix you accept." },
      { icon: ICON.receipt, title: "Numbered receipts", body: "Each paid order gets the next receipt number, in order." },
      { icon: ICON.books, title: "Straight into the books", body: "Every payment posts to the ledger in the same step." },
    ] },
    faq: [
      ["Does DELVE process mobile money or card payments?", "No. DELVE records each payment, its method and its reference. The money moves through your own M-Pesa, bank or card terminal, as it does today."],
      ["Are these TRA fiscal receipts?", "No. DELVE receipts are internal receipts and say so. VAT-registered businesses still need a TRA-approved fiscal device or service (EFD/VFD)."],
      ["Can I switch off methods I don't accept?", "Yes. Each business chooses which payment methods the counter offers, and in what order."],
      ["Can it print receipts?", "Receipts are shared from the phone as text and printed from the back office in a browser. Bluetooth receipt printers are not supported yet."],
    ],
    more: { title: "The rest of the platform", items: others("/products/counter") },
  },

  "kitchen-board": {
    hero: { scene: "kitchenBoard", eyebrow: "Products · Kitchen board", title: "The kitchen sees every order the moment it's sent",
      body: "Tickets land on a live board with a short beep, oldest first. Cooks move them from new to preparing to ready, and waiters see it on their phones." },
    steps: { title: "New, preparing, ready", items: [
      { title: "New tickets arrive with a beep", body: "A short sound plays as each ticket arrives. Mute it on a board that sits next to the dining room.", img: "/site/kitchen-sound.webp", alt: "Kitchen board with the sound switched on" },
      { title: "Oldest first, with the time waiting", body: "Each ticket shows its table, its dishes and notes, and how long it has been waiting.", img: "/site/kitchen-new-ticket.webp", alt: "Kitchen board with new tickets and their waiting times" },
      { title: "Preparing", body: "Start one dish or the whole ticket. The waiter can see what is cooking.", img: "/site/kitchen-preparing.webp", alt: "A ticket in the preparing column" },
      { title: "Ready to serve", body: "Mark it ready and the waiter's phone shows it at once.", img: "/site/kitchen-ready.webp", alt: "A ticket marked ready" },
    ] },
    rows: { title: "Made for a hot, busy kitchen", items: [
      { title: "On a phone, a tablet or any screen", body: "The board runs on the kitchen's Android phone or tablet. Owners and managers can also open it in the back office, in any browser.", img: "/site/bo-kitchen.webp", alt: "Kitchen board in the web back office", kind: "screen" },
      { title: "Only what needs cooking", body: "Mark drinks and packaged goods as not needing the kitchen in the menu, and they never clutter the board.", img: "/site/bo-menu.webp", alt: "Menu with a kitchen switch on each product", kind: "screen" },
    ] },
    triplet: { title: "Small things that matter at the pass", items: [
      { icon: ICON.note, title: "Notes come through", body: "“No pili pili” and “well done” show on the ticket, under the dish." },
      { icon: ICON.bell, title: "Sound per board", body: "Each board remembers whether its beep is on or off." },
      { icon: ICON.live, title: "One status everywhere", body: "Waiters, counter and back office see the same new, preparing and ready." },
    ] },
    faq: [
      ["Do I need a special kitchen screen?", "No. Any Android phone or tablet works, and owners and managers can open the board in the back office in a browser."],
      ["Can drinks skip the kitchen?", "Yes. Each product has a kitchen switch. Products that don't need cooking go straight to the bill."],
      ["What if the kitchen loses its connection?", "The app keeps what it has on screen and catches up when the connection returns."],
    ],
    more: { title: "The rest of the platform", items: others("/products/kitchen-board") },
  },

  "back-office": {
    hero: { scene: "live", eyebrow: "Products · Back office", title: "Run the business from any browser",
      body: "Watch today's takings and the floor live, look back over any range, and manage the menu, tables and staff. For owners and managers." },
    steps: { title: "Everything an owner needs, live", items: [
      { title: "Live", body: "Today's sales, VAT and average ticket, the floor and every open order, updating as it happens.", img: "/site/bo-live.webp", alt: "Live dashboard", kind: "screen" },
      { title: "Orders", body: "Every order with who took it, how it was paid and its receipt number. Filter, then export to CSV.", img: "/site/bo-orders.webp", alt: "Order history", kind: "screen" },
      { title: "Reports", body: "Sales by day, by payment method and by staff member, for any range up to 93 days.", img: "/site/bo-reports.webp", alt: "Sales report for 30 days", kind: "screen" },
      { title: "Menu", body: "Categories and products with prices, what is available today, and what goes to the kitchen.", img: "/site/bo-menu.webp", alt: "Menu editor", kind: "screen" },
    ] },
    rows: { title: "Set up once, then just run it", items: [
      { title: "Staff, roles and PINs", body: "Owners, managers, cashiers, waiters and kitchen staff each get their own login and see only their part. Switch off a login the moment someone leaves.", img: "/site/bo-staff.webp", alt: "Staff list with roles", kind: "screen" },
      { title: "Your business on every receipt", body: "Business name, TIN, VRN, address, phone, VAT rate and receipt footer, plus the payment methods you accept.", img: "/site/bo-settings.webp", alt: "Business settings with TIN, VRN and VAT rate", kind: "screen" },
    ] },
    triplet: { title: "Built for owners", items: [
      { icon: ICON.live, title: "Live, not refreshed", body: "Changes stream in as they happen, from every phone." },
      { icon: ICON.globe, title: "Any browser", body: "Nothing to install. Open it on a laptop, tablet or phone." },
      { icon: ICON.link, title: "Connects out", body: "Signed webhooks send each order and payment to tools you already use." },
    ] },
    showcase: { eyebrow: "The owner's view", title: "The whole day on one screen", body: "Today's takings, the floor and every open order, updating by itself as staff work.", img: "/site/bo-live.webp", alt: "Live back office: today's sales, the floor and open orders", path: "live" },
    faq: [
      ["Is the back office in Swahili?", "The back office is in English for now. The phone apps run in Swahili or English."],
      ["Can I see several branches together?", "Not yet. Each DELVE business is one location."],
      ["Can I get my data out?", "Orders, reports, statements and stock export to CSV, and statements have a print view."],
    ],
    more: { title: "The rest of the platform", items: others("/products/back-office") },
  },

  books: {
    hero: { scene: "books", eyebrow: "Products · Books and tax", title: "Books that keep themselves",
      body: "Every sale posts to a double-entry ledger as it is paid. Statements, VAT and month end come from the same figures, so the books always agree with the till." },
    steps: { title: "From the till to the statements", items: [
      { title: "Statements, always current", body: "Profit and loss, balance sheet, cash flow, changes in equity and trial balance for any period, compared with the one before.", img: "/site/bo-statements.webp", alt: "Profit and loss for November", kind: "screen" },
      { title: "Every account's money", body: "Bank, cash, petty cash, each mobile money wallet and card takings, each with its own balance and count.", img: "/site/bo-money.webp", alt: "Money accounts with balances", kind: "screen" },
      { title: "VAT and income tax", body: "VAT on sales and purchases for each month, declared in one step, and an estimate of income tax from the profit.", img: "/site/bo-tax.webp", alt: "VAT for November, declared", kind: "screen" },
      { title: "Close the month", body: "Fifteen checks before a month closes, so its figures can't change by accident.", img: "/site/bo-month-end.webp", alt: "Month end with every check passed", kind: "screen" },
    ] },
    rows: { title: "Accounting you can trust", items: [
      { title: "A journal that is never rewritten", body: "Every entry behind the statements, with where it came from. Entries are never edited or deleted, only reversed, so the record stays complete.", img: "/site/bo-journal.webp", alt: "Journal of entries", kind: "screen" },
      { title: "Sales post themselves", body: "The day's sales, VAT, discounts and each payment method go to the ledger in the same step as the payment. Nobody types the takings in.", points: ["Sales in the books match the reports to the shilling", "Change given is netted off cash", "Part-payments on open orders are kept apart"], img: "/site/pay-mpesa-split.webp", alt: "A payment being taken on the counter" },
      { title: "A chart your accountant knows", body: "A standard chart of accounts, opening balances and statements laid out the way accountants expect. Print them or export to CSV.", img: "/site/bo-books.webp", alt: "Chart of accounts with balances", kind: "screen" },
    ] },
    triplet: { title: "Proper double entry", items: [
      { icon: ICON.scale, title: "Always balanced", body: "Every entry balances, and the whole ledger nets to zero." },
      { icon: ICON.history, title: "Reversed, never edited", body: "Mistakes are undone with a reversing entry, on the record." },
      { icon: ICON.lock, title: "Closed means closed", body: "A closed month's figures cannot change unless the owner reopens it." },
    ] },
    showcase: { eyebrow: "Statements", title: "Figures that add up to the shilling", body: "Every line in every statement is the sum of posted entries. Nothing is typed into a report.", img: "/site/bo-statements.webp", alt: "Profit and loss and balance sheet in the back office", path: "statements" },
    faq: [
      ["Do I still need an accountant?", "DELVE keeps the books and works out VAT and an income tax estimate, but tax returns remain yours and your accountant's to file. The income tax figure is an estimate, not a TRA filing."],
      ["Does DELVE file VAT with TRA?", "No. DELVE works out the month's VAT and records the return in the books. You file the same figures with TRA."],
      ["Can I start in the middle of the year?", "Yes. Choose the day the books start and enter your opening balances. Sales from that day on post themselves."],
      ["What isn't included yet?", "Bank statement import, budgets, customer credit sales and several branches in one set of books are not built yet."],
    ],
    more: { title: "The rest of the platform", items: others("/products/books") },
  },

  "stock-and-payroll": {
    hero: { scene: "stock", eyebrow: "Products · Stock, suppliers and pay", title: "Purchases, stock and payroll in the same books",
      body: "Record supplier bills and what they brought in, count your stock, pay staff with PAYE, NSSF, WCF and SDL worked out, and keep a register of equipment." },
    steps: { title: "Everything that costs you money", items: [
      { title: "Suppliers and bills", body: "Every bill with its due date and what is still owed, grouped by how old it is.", img: "/site/bo-suppliers.webp", alt: "Suppliers with bills still owed", kind: "screen" },
      { title: "Stock you can count", body: "Receive goods with a bill, record waste and use, and count the shelves. Stock is valued at average cost.", img: "/site/bo-stock.webp", alt: "Stock with quantities and values", kind: "screen" },
      { title: "People and payroll", body: "Salaries, time off and a monthly payroll with PAYE, NSSF, WCF and SDL worked out and posted.", img: "/site/bo-people.webp", alt: "People and pay with five staff", kind: "screen" },
      { title: "Equipment", body: "A register of what the business owns, depreciated month by month.", img: "/site/bo-assets.webp", alt: "Asset register with a chest freezer", kind: "screen" },
    ] },
    triplet: { title: "Linked to the rest of DELVE", items: [
      { icon: GLYPH.stock, title: "Stock follows sales", body: "Link a stock item to a product and each sale uses it up." },
      { icon: ICON.books, title: "One set of books", body: "Bills, stock, payroll and depreciation all post to the same ledger." },
      { icon: ICON.receipt, title: "Advances recovered", body: "Staff advances come back out of the next payroll." },
    ] },
    showcase: { eyebrow: "Stock", title: "Know what's on the shelf and what it's worth", body: "Quantities, average cost and value for every stock item, kept up to date as bills and counts are recorded.", img: "/site/bo-stock.webp", alt: "Stock register with quantities, average cost and value", path: "stock" },
    faq: [
      ["Which payroll rates does DELVE use?", "PAYE bands, NSSF 10% plus 10%, WCF 0.5%, and SDL 3.5% once ten or more people are employed, as checked in November 2026. Each charge can be switched off for your business."],
      ["How is stock valued?", "At weighted average cost. Between counts, purchases count as cost of sales; a count sets the stock figure and posts the difference."],
      ["Does it do recipes?", "One product can use one stock item for each sale. Full recipe costing is not built yet."],
    ],
    more: { title: "The rest of the platform", items: others("/products/stock-and-payroll") },
  },

  restaurants: {
    hero: { scene: "system", eyebrow: "Businesses · Restaurants and cafés", title: "Waiters, kitchen and counter working as one",
      body: "Orders go from the table to the kitchen to the till without a shout across the room, and the books keep up on their own." },
    steps: { title: "How a table flows through DELVE", items: [
      { title: "Seat the table", body: "Tables by zone, inside and outside, with seats. Waiters see who is free, eating or waiting for the bill.", img: "/site/restaurant-floor.webp", alt: "Floor plan with tables inside and outside" },
      { title: "Send the order", body: "Dishes and notes go to the kitchen board with a beep.", img: "/site/waiter-cart.webp", alt: "Order ready to send" },
      { title: "Cook and serve", body: "The kitchen marks dishes ready and the waiter sees it straight away.", img: "/site/kitchen-new-ticket.webp", alt: "Kitchen board" },
      { title: "Pay and close", body: "The counter takes cash, mobile money or card, splits the bill if needed and shares the receipt.", img: "/site/pay-mpesa-split.webp", alt: "Pay sheet with M-Pesa" },
    ] },
    rows: { title: "Made for restaurants", items: [
      { title: "Takeaway alongside dine-in", body: "Takeaway and counter orders sit alongside table orders and go through the same kitchen and counter.", img: "/site/counter-quick-sale.webp", alt: "Counter with a takeaway option" },
      { title: "The owner sees it all, live", body: "Today's takings, the floor and every open order in the back office, from anywhere.", img: "/site/bo-live.webp", alt: "Live back office", kind: "screen", link: { href: "/products/back-office", label: "About the back office" } },
      { title: "Books, stock and payroll included", body: "The same system keeps the ledger, counts stock and runs payroll for your team.", img: "/site/bo-statements.webp", alt: "Profit and loss", kind: "screen", link: { href: "/products/books", label: "About the books" } },
    ] },
    triplet: { title: "Roles that match your team", items: [
      { icon: GLYPH.tables, title: "Waiters", body: "The floor and their own orders." },
      { icon: GLYPH.kitchen, title: "Kitchen", body: "The kitchen board and nothing else." },
      { icon: GLYPH.receipt, title: "Cashiers", body: "The counter, payments and discounts." },
    ] },
    showcase: { eyebrow: "Back office", title: "Follow service from anywhere", body: "See which tables are busy, what's still in the kitchen and what's been paid, as it happens.", img: "/site/bo-live.webp", alt: "Live back office with the floor and open orders", path: "live" },
    faq: [
      ["How many phones do I need?", "As many as you have people taking orders, plus one for the kitchen and one for the counter. Any Android phone or tablet will do."],
      ["Can the owner check in from home?", "Yes. The back office runs in any browser and shows the day live."],
      ["Does it work for a café without table service?", "Yes. Counter and takeaway orders work without tables, through the same kitchen board."],
    ],
    more: { title: "Explore the platform", items: PRODUCTS },
  },

  shops: {
    hero: { scene: "shop", eyebrow: "Businesses · Shops and dukas", title: "A fast counter, and books that add up",
      body: "Search or tap to sell, take any payment, share the receipt, and let the books, stock and VAT keep up by themselves. No tables or kitchen, nothing you don't need." },
    steps: { title: "Selling, without the fuss", items: [
      { title: "Find it fast", body: "Search by name or browse categories, then adjust the quantity.", img: "/site/shop-counter.webp", alt: "Shop counter with product search" },
      { title: "Take the money", body: "Cash with change worked out, or mobile money and card with the reference.", img: "/site/pay-cash-change.webp", alt: "Cash payment with change" },
      { title: "Share the receipt", body: "A clear receipt, shared from the phone in a tap.", img: "/site/duka-receipt.webp", alt: "Receipt for a shop sale" },
      { title: "Close the day", body: "See the day's sales and share a summary of the takings.", img: "/site/day-summary.webp", alt: "Today's sales on the counter" },
    ] },
    rows: { title: "Grows with the shop", items: [
      { title: "Stock you can trust", body: "Receive goods from supplier bills, count the shelves and see what your stock is worth.", img: "/site/bo-stock.webp", alt: "Stock register", kind: "screen", link: { href: "/products/stock-and-payroll", label: "About stock" } },
      { title: "In Swahili or English", body: "Receipts and screens on the phone in the language your staff prefer.", img: "/site/swahili-receipt.webp", alt: "Swahili receipt" },
    ] },
    triplet: { title: "Only what a shop needs", items: [
      { icon: GLYPH.receipt, title: "Counter only", body: "No tables or kitchen screens to get in the way." },
      { icon: ICON.split, title: "Any payment", body: "Cash, mobile money and card, split any way." },
      { icon: ICON.books, title: "Books included", body: "Sales, VAT and stock post to the ledger themselves." },
    ] },
    showcase: { eyebrow: "Reports", title: "See how the money came in", body: "Sales by day, by payment method and by staff member, from the same records as the till, with a CSV export.", img: "/site/bo-reports.webp", alt: "Sales reports in the back office", path: "reports" },
    faq: [
      ["Can I use barcodes?", "Not yet. Products are found by search or by category."],
      ["Can I give a regular customer a discount?", "Yes. Cashiers can take an amount or a percentage off a sale and note why."],
      ["Do I need a computer?", "No. The counter runs on an Android phone or tablet. The back office opens in any browser when you want it."],
    ],
    more: { title: "Explore the platform", items: PRODUCTS },
  },

  payments: {
    hero: { scene: "pay", eyebrow: "Payments", title: "Take the money your customers already use",
      body: "Cash, M-Pesa, Tigo Pesa, Airtel Money, HaloPesa and card. Split one bill across several, and see every shilling by method in the reports and the books." },
    steps: { title: "Every payment, accounted for", items: [
      { title: "Choose the method", body: "Only the methods your business accepts, in the order you choose.", img: "/site/pay-mpesa-split.webp", alt: "Pay sheet with payment methods" },
      { title: "Reference for mobile money", body: "The transaction ID is typed in for mobile money, so every payment can be matched later.", img: "/site/pay-mpesa-ref.webp", alt: "M-Pesa reference required" },
      { title: "Change for cash", body: "Cash can be more than the bill. The change shows at once.", img: "/site/pay-cash-change.webp", alt: "Cash with change" },
      { title: "By method, everywhere", body: "Receipts, order lists, reports and the books all show how each order was paid.", img: "/site/bo-reports.webp", alt: "Report by payment method", kind: "screen" },
    ] },
    rows: { title: "From the till to the bank", items: [
      { title: "A money account for each method", body: "Cash on hand, each mobile money wallet and card takings each have their own account in the books, with counts to check them against reality.", img: "/site/bo-money.webp", alt: "Money accounts", kind: "screen", link: { href: "/products/books", label: "About the books" } },
      { title: "Never charged twice", body: "Each payment carries its own ID. If a connection drops and the phone sends it again, it is recorded once.", img: "/site/offline-synced.webp", alt: "Orders synced after reconnecting" },
    ] },
    triplet: { title: "Honest about what it does", items: [
      { icon: ICON.receipt, title: "Recorded, not processed", body: "DELVE records payments. The money moves through your own wallets, bank and card terminal." },
      { icon: ICON.split, title: "Split bills", body: "One bill can be paid by several methods." },
      { icon: ICON.books, title: "Fees in the books", body: "Bank and mobile money charges have their own cost account." },
    ] },
    faq: [
      ["Does DELVE connect to M-Pesa or card machines?", "Not directly. The cashier types the transaction reference from the customer's message or the card slip, and DELVE records it."],
      ["Can a customer pay part by M-Pesa and part in cash?", "Yes. Take each part with its own method until the bill is paid in full."],
      ["Can I accept only some methods?", "Yes. Each business switches methods on or off and sets their order."],
    ],
    more: { title: "Explore the platform", items: PRODUCTS },
  },

  trust: {
    hero: { scene: "roles", eyebrow: "Security and reliability", title: "Built to be trusted with your money and your numbers",
      body: "A PIN and a role for every person, a record of every change, books that are never rewritten, and phones that keep selling when the internet drops." },
    steps: { title: "How DELVE keeps things right", items: [
      { title: "Roles for every job", body: "Owner, manager, cashier, waiter and kitchen. Each person signs in with their own PIN and sees only their part.", img: "/site/roles.webp", alt: "Owner choosing between modules" },
      { title: "Offline first", body: "Phones save every order and payment before sending it, and show what is waiting.", img: "/site/offline-pending.webp", alt: "Offline with an order waiting" },
      { title: "Back in sync, nothing lost", body: "When the connection returns, everything is sent in order. Anything sent twice is recorded once.", img: "/site/offline-synced.webp", alt: "Synced after reconnecting" },
      { title: "Closed months stay closed", body: "Fifteen checks before a month closes; after that its figures cannot change.", img: "/site/bo-month-end.webp", alt: "Month end checks", kind: "screen" },
    ] },
    rows: { title: "Safeguards built in", items: [
      { title: "Sent items are locked", body: "Once a dish has gone to the kitchen, only a manager or owner can void it, and a voided order stays on the record.", img: "/site/manager-void.webp", alt: "Manager voiding an order" },
      { title: "Books for owners only", body: "The back office and the books are for owners and managers. Book figures are never sent to staff phones or to webhooks.", img: "/site/bo-statements.webp", alt: "Statements in the back office", kind: "screen" },
    ] },
    triplet: { title: "Under the hood", items: [
      { icon: ICON.lock, title: "Each business sealed off", body: "One business can never see another's orders, staff or books." },
      { icon: ICON.history, title: "Every change logged", body: "Each change is written to a log at the moment it happens." },
      { icon: ICON.link, title: "Signed webhooks", body: "Changes sent to your systems carry a signature you can check." },
    ] },
    faq: [
      ["What stops someone guessing a PIN?", "Repeated wrong PINs for a username are locked out for a while, and every person has their own PIN."],
      ["What happens when someone leaves?", "Deactivate their login in the back office and they can no longer sign in. Their past orders keep their name."],
      ["Can staff see the takings or the books?", "No. Staff see their own work. The back office and books are for owners and managers."],
    ],
    more: { title: "Explore the platform", items: PRODUCTS },
  },

  offline: {
    hero: { scene: "offline", eyebrow: "Platform · Works offline", title: "Keeps selling when the internet drops",
      body: "Orders and payments are saved on the phone first. When the network comes back, everything is sent by itself, in the order it happened, and nothing is counted twice.",
      secondary: { href: "/how-it-works", label: "How it works" } },
    steps: { title: "What happens when the network goes", items: [
      { title: "The phone shows it's offline", body: "A banner says the phone is offline, and every order and payment made from then on is saved on the phone first.", img: "/site/offline-pending.webp", alt: "Waiter app marked offline with an order waiting to sync" },
      { title: "Staff keep working", body: "Waiters keep taking orders and the counter keeps taking payment. A badge shows how much is still waiting to go.", img: "/site/swahili-offline.webp", alt: "Waiter app in Swahili while offline" },
      { title: "Back online, it syncs by itself", body: "When the connection returns, the waiting changes are sent one by one, in the order they were made. No one has to press anything.", img: "/site/offline-synced.webp", alt: "Waiter app back online with everything synced" },
      { title: "The back office catches up live", body: "As each change arrives, the back office updates on its own, without a refresh.", img: "/site/bo-live.webp", alt: "Live back office with today's orders", kind: "screen" },
    ] },
    rows: { title: "Built so nothing is lost or doubled", items: [
      { title: "Every sale carries its own ID", body: "Each order, item and payment is given its ID on the phone that made it. If a send is retried after a dropped connection, the server sees the same ID and records it only once.", points: ["No double payments after a retry", "No duplicate orders", "Sent in the order they were made"], img: "/site/pay-mpesa-ref.webp", alt: "Pay sheet with an M-Pesa transaction reference" },
      { title: "Problems are shown, not hidden", body: "If the server refuses a change when it arrives, the phone shows it in a banner so someone can look at it or discard it, and the next refresh from the server puts the phone right.", img: "/site/waiter-cart.webp", alt: "Waiter app order screen" },
    ] },
    triplet: { title: "Offline by design", items: [
      { icon: ICON.wifi, title: "Saved on the phone first", body: "Every change is stored on the phone before it is sent anywhere." },
      { icon: ICON.history, title: "Sent in order", body: "Changes go to the server in the order they happened." },
      { icon: ICON.lock, title: "Recorded once", body: "A change sent twice is only ever recorded once." },
    ] },
    faq: [
      ["Does every screen work offline?", "The waiter, counter and kitchen apps on Android phones and tablets do. The back office is a web page and needs a connection."],
      ["Will the kitchen see an order made while the waiter's phone was offline?", "Not until that phone reconnects. Phones don't talk to each other directly, so an order reaches the kitchen board once it has reached the server."],
      ["Can someone sign in while offline?", "Signing in needs a connection. Once someone is signed in, the phone keeps working without one."],
      ["What if the same order was changed on two phones?", "The server's copy wins. Each phone is brought into line with it as soon as it syncs."],
    ],
    more: { title: "Explore the platform", items: PRODUCTS },
  },
};
