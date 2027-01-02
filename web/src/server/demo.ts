// Demo businesses (SPEC §8). Idempotent: existing businesses are left untouched unless `reset` is set.
// Used by `npm run seed` and, when DEMO_SEED=1, at server boot (hosted previews whose disk starts empty).
import { randomUUID as uuid } from "node:crypto";
import type { BizRow, StaffRow } from "./auth.ts";
import { setup } from "./books/ledger.ts";
import { postCount, putItem } from "./books/stock.ts";
import { setConnect } from "./connect.ts";
import { all, get, tx } from "./db.ts";
import { addPayment, billOrder, createOrder, createOrderBody, loadOrder, sendOrder, setDiscount, voidOrder } from "./orders.ts";
import { byCode, inCustomer, registry } from "./platform.ts";
import { DAY, eatDate, eatDayStart } from "./time.ts";
import { addStaff, createBusiness } from "./provision.ts";

const DEMO = [
  { code: "DEMO", name: "Mgahawa wa Demo", vertical: "restaurant" as const, tin: "123-456-789",
    team: [["manager", "Meneja", "manager", "222222"], ["cashier", "Keshia", "cashier", "333333"], ["waiter1", "Juma", "waiter", "444444"],
      ["waiter2", "Neema", "waiter", "555555"], ["kitchen", "Jiko", "kitchen", "666666"]] as const },
  { code: "DUKA", name: "Duka la Demo", vertical: "retail" as const, tin: "987-654-321", team: [] as const },
];

export const DEMO_LOGINS = "DEMO owner/111111 manager/222222 cashier/333333 waiter1/444444 waiter2/555555 kitchen/666666 · DUKA owner/111111";

export async function seedDemo({ reset = false, log = console.log }: { reset?: boolean; log?: (m: string) => void } = {}) {
  for (const d of DEMO) {
    const existing = byCode(d.code);
    if (existing && reset) {
      if (existing.mode !== "demo") throw new Error("Will not reset a live customer");
      registry().prepare("DELETE FROM customers WHERE id=?").run(existing.id); // archive old file
    } else if (existing) { log(`${d.code}: already exists (use --reset to recreate)`); continue; }
    const { business } = await createBusiness({
      code: d.code, name: d.name, vertical: d.vertical, vatRatePercent: 18, tin: d.tin, sampleData: true,
      owner: { name: "Mmiliki", username: "owner", pin: "111111" },
    }, Date.now(), { mode: "demo", expiresAt: null });
    for (const [username, name, role, pin] of d.team) await addStaff(business.id, { username, name, role, pin });
    log(`${d.code}: created (${d.vertical})`);
  }
}

/** Six weeks of made-up sales for the DEMO restaurant, so a hosted preview has something to show. Only a demo business, and only one that never sold anything. */
export function seedSales(now = Date.now()) {
  const c = byCode("DEMO");
  if (!c || c.mode !== "demo") return;
  inCustomer(c, () => {
    if (get("SELECT 1 FROM orders LIMIT 1")) return;
    const biz = get<BizRow>("SELECT * FROM businesses")!, team = all<StaffRow>("SELECT * FROM staff"), menu = all<{ id: string; name: string }>("SELECT id, name FROM products ORDER BY name"), tables = all<{ id: string }>("SELECT id FROM dining_tables ORDER BY name");
    const who = (u: string) => team.find((s) => s.username === u)!, owner = who("owner"), floor = [who("waiter1"), who("waiter2"), who("cashier")], HOURS = [2, 5, 7, 6, 8, 16, 20, 14, 7, 6, 10, 14, 12, 5], WEEK = [1.2, 1, 1, 1, 1.05, 1.4, 1.6];
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, of = <T>(l: T[]) => l[Math.floor(rnd() * l.length)], hour = () => { let t = rnd() * HOURS.reduce((a, b) => a + b), h = 0; while ((t -= HOURS[h]) > 0) h++; return 8 + h + rnd(); };
    const lines = (n: number) => Array.from({ length: n }, () => ({ id: uuid(), productId: of(menu).id, qty: rnd() < 0.3 ? 2 : 1 }));
    tx(() => {
      const start = eatDayStart(now);
      setup(biz, owner, { from: eatDate(start - 42 * DAY), balances: [{ code: "1000", amount: 400_000 }] }, now);
      for (let d = 42; d >= 0; d--) for (let i = Math.round(16 * WEEK[new Date(start - d * DAY + DAY / 2).getUTCDay()] * (0.9 + rnd() * 0.2)); i > 0; i--) {
        const at = Math.round(start - d * DAY + hour() * 3600_000), id = uuid();
        if (at > now - 20 * 60_000) continue;
        createOrder(biz, of(floor), createOrderBody.parse({ id, ...(rnd() < 0.7 ? { type: "dine_in", tableId: of(tables).id } : { type: "counter" }), items: lines(1 + Math.floor(rnd() * 3)) }), at);
        if (rnd() < 0.015) { voidOrder(biz, id, "Guest left", at + 600_000); continue; }
        if (rnd() < 0.03) setDiscount(biz, owner, id, { amount: 500, reason: "Regular guest" }, at + 300_000);
        sendOrder(biz, id, at + 60_000);
        const m = rnd(), method = m < 0.42 ? "cash" : m < 0.74 ? "mpesa" : m < 0.84 ? "tigopesa" : m < 0.93 ? "airtelmoney" : "card";
        addPayment(biz, who("cashier"), id, { id: uuid(), method, amount: loadOrder(biz.id, id)!.total, reference: method === "cash" ? undefined : `DEMO${Math.floor(rnd() * 1e7)}` }, at + 1800_000);
      }
      // Dishes of finished orders were served long ago: nothing old waits in the kitchen.
      for (const o of all<{ id: string }>("SELECT id FROM orders WHERE status = 'paid'")) get("UPDATE order_items SET status = 'served' WHERE orderId = ? RETURNING id", o.id);
      tables.slice(0, 4).forEach((t, i) => { const id = uuid(), at = now - (46 - i * 11) * 60_000; createOrder(biz, floor[i % 2], createOrderBody.parse({ id, type: "dine_in", tableId: t.id, items: lines(3) }), at); sendOrder(biz, id, at + 60_000); if (!i) billOrder(biz, id, now - 4 * 60_000); });
      const count = ([["Kuku", "kg", 8, 9000, 22, "Chips Kuku", 350], ["Mchele", "kg", 15, 2800, 41, "Pilau", 250], ["Samaki", "kg", 5, 14_000, 3, "Samaki Choma", 600], ["Soda", "bottle", 48, 700, 120, "Soda", 1000], ["Maji", "bottle", 48, 450, 96, "Maji", 1000], ["Maziwa", "L", 8, 2200, 11, "Chai ya Maziwa", 200]] as const).map(([name, unit, reorder, cost, on, dish, perSale]) => { const itemId = uuid(); putItem(biz, owner, itemId, { name, unit, cost, reorder: reorder * 1000, productId: menu.find((p) => p.name === dish)?.id, perSale }, now); return { itemId, qty: on * 1000 }; });
      postCount(biz, owner, { id: uuid(), date: eatDate(now), items: count, note: undefined }, now);
      setConnect(biz, { shop: true });
    });
  });
}
