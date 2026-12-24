# Product

## Register

product

The back-office web app and the Android POS are product surfaces (design serves the work). The public website (`web/src/app/(site)`) is the brand surface: treat tasks there with the brand register.

## Users

- **Owner**: runs a restaurant, café, bar or shop in Tanzania. Checks the business on a phone between other jobs, and at a desk at month end. Wants to know what came in today, what needs doing, and whether the business is making money.
- **Manager**: runs the floor and the back-office day to day: menu, tables, staff logins, stock, suppliers, money counts, people and leave.
- **Accountant**: often an outside bookkeeper. Works only in the books and HR: statements, money, bank statement, suppliers, payroll, tax, month end. Long focused sessions at a desk.
- **Cashier, waiter, kitchen**: use the Android POS (and the web Clock page to clock in and out). Short, fast, busy-hour tasks with gloves, glare and noise.

## Product Purpose

DELVE runs the whole business in one system: the till (waiter app, counter, kitchen board), the books (a double-entry ledger that till sales post into automatically), and the office (stock, suppliers, payroll, attendance, assets, VAT, bank reconciliation, month end). One server is the source of truth, the apps keep selling offline, and every figure in every statement is the sum of posted entries. Success: an owner who opens one page and sees today's takings and the few things that need doing; an accountant who closes a month without a spreadsheet; staff who never see a debit or a credit.

## Brand Personality

Competent, plain-spoken, trustworthy. Talks the way the business does ("what came in", "owed to the TRA", "who is in today"), not the way accounting software does. Calm where the work is careful, quick where the work is busy. Must feel better made than QuickBooks or a generic SaaS admin.

## Anti-references

- QuickBooks and Tally: dense grey forms, accounting jargon on every label.
- Generic SaaS admin templates: identical white cards, a big hero number with a gradient, the same table on every page.
- Marketing sites that invent customers, logos, stats or features. Every claim on the website must be true of what is built (no TRA fiscal receipts; mobile money and card are recorded, not processed).

## Design Principles

1. **Plain words over accounting words.** A manager never needs to know what a credit is.
2. **Show what needs doing next.** Surfaces lead with the work waiting, not totals for their own sake.
3. **Nothing is guessed, nothing is hidden.** When a figure is provisional, say so; when an action is refused, say why and what to do instead.
4. **Each role gets the room it works in.** The till is fast and big-target; the books are a quiet office; the owner's home is a short list.
5. **Lean.** One way to do each thing. No feature without a real job behind it.

## Accessibility & Inclusion

WCAG 2.1 AA in every theme (Carbon, Deep Teal, Steel, Mist): 4.5:1 body text, visible focus, full keyboard use, touch targets ≥ 44 px on web and 48 dp on Android. Respect reduced motion. Short labels so the UI can be translated to Swahili.
