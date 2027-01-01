// The receipt as a model and as text to share. Pure: no server.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { receiptModel, receiptText } from "../src/lib/pos/receipt.ts";
import { withTotals } from "../src/lib/pos/ops.ts";
import { translator, type Lang } from "../src/lib/pos/text.ts";
import type { Business, Order } from "../src/lib/types.ts";

const business = {
  name: "Emwani Cafe", address: "Mikocheni, Dar es Salaam", phone: "0712 345 678", tin: "123-456-789", vrn: "40-012345-X", receiptFooter: "Asante sana! Karibu tena.", vatRatePercent: 18,
  paymentMethods: ["cash"], payMethods: [{ id: "cash", needsRef: false, on: true }, { id: "selcom", name: "Selcom", needsRef: true, on: true }],
} as unknown as Business;
const item = (name: string, unitPrice: number, qty: number, more = {}) => ({ id: name, productId: null, name, unitPrice, qty, status: "served" as const, voided: false, ...more });
const at = Date.UTC(2026, 11, 31, 11, 32);   // 14:32 in East Africa
const paid: Order = withTotals({
  id: "o", number: 46, type: "dine_in", staffId: "s", customerName: "Asha", status: "paid", receiptNo: 123, createdAt: at - 600_000, updatedAt: at + 5, closedAt: at, discount: 1000, discountReason: "staff meal",
  items: [item("Chipsi kuku", 9000, 2, { note: "bila pilipili" }), item("Soda", 1500, 1), item("Cancelled thing", 9999, 1, { voided: true })],
  payments: [{ id: "a", method: "cash", amount: 10_000, staffId: "s", createdAt: at }, { id: "b", method: "selcom", amount: 10_000, reference: "12345", staffId: "s", createdAt: at }], subtotal: 0, total: 0, vat: 0, paid: 0,
}, 18);
const bill: Order = withTotals({ ...paid, status: "billing", receiptNo: undefined, closedAt: undefined, updatedAt: at, payments: [] }, 18);
const model = (o: Order, lang: Lang = "en", table: string | undefined = "5", b = business) => receiptModel(b, o, table, "Neema", translator(lang)), text = (...a: Parameters<typeof model>) => receiptText(model(...a));

describe("receipt", () => {
  // The same text as in ReceiptTextTest.kt: both apps share the same receipt.
  it("is shared as tidy text, in Swahili too", () => assert.equal(text(paid, "sw"), `EMWANI CAFE
Mikocheni, Dar es Salaam
Simu 0712 345 678
TIN 123-456-789  VRN 40-012345-X
--------------------------------
RISITI R-000123          Oda #46
Meza 5         31 Des 2026 14:32
Mteja: Asha
Umehudumiwa na Neema
--------------------------------
IDADI BIDHAA               KIASI
  2   Chipsi kuku         18,000
      @ 9,000
      Maelezo: bila pilipili
  1   Soda                 1,500
--------------------------------
Jumla ndogo               19,500
Punguzo (staff meal)      -1,000
JUMLA                 TZS 18,500
VAT 18% imejumuishwa       2,822
--------------------------------
Pesa taslimu              10,000
Selcom (muamala 12345)    10,000
Chenji                     1,500
--------------------------------
IMELIPWA
Asante sana! Karibu tena.
Risiti ya ndani, si risiti ya
kodi ya TRA`));

  it("is a bill until it is paid, with what is left to pay", () => {
    const t = text(bill); assert.match(t, /\nBILL +Order #46\n/); assert.match(t, /\nTo pay +TZS 18,500\n/); assert.doesNotMatch(t, /RECEIPT|PAID|R-0|pending/);
    assert.match(text(bill, "sw"), /\nBILI +Oda #46\n[^]+\nKiasi cha kulipa +TZS 18,500\n/);
    assert.match(text(withTotals({ ...bill, payments: paid.payments.slice(0, 1) }, 18)), /\nCash +10,000\nTo pay +TZS 8,500\n-/);
  });
  it("takes a footer with a line far to the right", { timeout: 5000 }, () => {
    const t = text(paid, "en", "5", { ...business, receiptFooter: `Thank you\n${" ".repeat(40)}Welcome back to our cafe by the sea` } as Business);
    assert.ok(t.split("\n").every((l) => l.length <= 32)); assert.match(t.replace(/\s+/g, " "), /Thank you Welcome back to our cafe by the sea/);
  });
  it("paid offline it is a receipt that waits for its number", () => {
    const t = text({ ...paid, receiptNo: undefined, number: 0, closedAt: undefined, updatedAt: at }, "en", "");
    assert.match(t, /\nRECEIPT \(number pending\)\n31 Dec 2026 14:32\n/); assert.match(t, /\nPAID\n/); assert.doesNotMatch(t, /#|Table/);
  });
  it("leaves no gaps, and keeps the VAT rate it was sold at", () => {
    const o = withTotals({ ...paid, type: "counter", customerName: " ", discount: 0, payments: [{ ...paid.payments[0], amount: 19_500 }] }, 0), bare = { name: "Demo", vatRatePercent: 18, paymentMethods: [] } as unknown as Business;
    const t = receiptText(receiptModel(bare, o, undefined, undefined, translator("en")));
    assert.match(t, /^DEMO\n-+\nRECEIPT R-000123 +Order #46\nCounter sale +31 Dec 2026 14:32\n-+\nQTY ITEM +AMOUNT\n/); assert.match(t, /\n-+\nPAID\nInternal receipt, not a TRA\nfiscal receipt$/);
    assert.doesNotMatch(t, /Subtotal|Discount|VAT|Change|To pay|Customer|Served|\n\n/);
    assert.equal(model(paid, "en", "5", { ...business, vatRatePercent: 20 }).vat!.label, "VAT 18% included");
    assert.equal(model(paid, "en", "Table 4").place, "Table 4"); assert.equal(model({ ...paid, type: "takeaway" }).place, "Takeaway");
    assert.equal(model({ ...paid, closedAt: Date.UTC(2026, 11, 31, 21, 30) }).date, "1 Jan 2027 00:30");
  });
  it("never pushes an amount out, whatever is too long", () => {
    const o = withTotals({ ...paid, customerName: "Mheshimiwa Mwanaisha Abdulrahman Mwinyimkuu", discountReason: "mteja wa kila siku tangu tufungue", items: [
      item("Samaki Choma na Ugali Maalum ya Nyumbani kwa watu wanne", 12_345_678, 1, { note: "samaki wakavu sana, ugali laini, kachumbari pembeni" }), item("Kilimanjaronationalparkspecialplatter", 900, 120)],
      payments: [{ ...paid.payments[0], method: "tigopesa", amount: 2_345_678, reference: "QJK1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ0123" }, { ...paid.payments[0], amount: 11_000_000 }] }, 18);
    for (const lang of ["en", "sw"] as const) {
      const lines = text(o, lang).split("\n");
      for (const l of lines) assert.ok(l.length <= 32, l);
      for (const a of ["12,345,678", "108,000", "TZS 12,452,678", "2,345,678", "11,000,000"]) assert.ok(lines.some((l) => l.endsWith(` ${a}`) && l.length === 32), `${a} in\n${lines.join("\n")}`);
    }
  });
});
