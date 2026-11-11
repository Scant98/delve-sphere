import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { PROVISION_KEY, type Api } from "./harness.ts";

export const uuid = () => randomUUID();

export interface Tenant {
  code: string; businessId: string; vertical: string;
  owner: string; manager: string; cashier: string; waiter: string; waiter2: string; kitchen: string;
  ids: Record<string, string>;                // staff ids by key
  product: Record<string, { id: string; price: number }>; tableId: string;
}

/** Provision a business over HTTP, then create one staff member per role via PUT /staff and log each in. */
export async function tenant(api: Api, vertical: "restaurant" | "retail" = "restaurant", name = "Test Biz"): Promise<Tenant> {
  const p = await api.call("POST", "/businesses", { headers: { "x-provision-key": PROVISION_KEY }, body: { name, vertical, owner: { name: "Boss", username: "boss", pin: "123456" }, sampleData: true } });
  assert.equal(p.status, 201, JSON.stringify(p.body));
  const code = p.body.business.code as string;
  const t = { code, businessId: p.body.business.id, vertical, owner: p.body.token, ids: {}, product: {} } as unknown as Tenant;
  const roles: [string, string][] = vertical === "restaurant"
    ? [["manager", "manager"], ["cashier", "cashier"], ["waiter", "waiter"], ["waiter2", "waiter"], ["kitchen", "kitchen"]]
    : [["manager", "manager"], ["cashier", "cashier"]];
  for (const [key, role] of roles) {
    const id = uuid();
    const r = await api.put(`/staff/${id}`, t.owner, { name: key, username: key, role, pin: "654321" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    t.ids[key] = id;
    const l = await api.login(code, key, "654321");
    assert.equal(l.status, 200, JSON.stringify(l.body));
    (t as unknown as Record<string, string>)[key] = l.body.token;
  }
  const snap = await api.get("/snapshot", t.owner);
  for (const pr of snap.body.products) t.product[pr.name] = { id: pr.id, price: pr.price };
  t.tableId = snap.body.tables[0]?.id;
  return t;
}

/** Create a product with a given price (used for VAT vectors). */
export async function product(api: Api, t: Tenant, name: string, price: number, needsPrep = true): Promise<string> {
  const snap = await api.get("/snapshot", t.owner);
  const id = uuid();
  const r = await api.put(`/products/${id}`, t.owner, { categoryId: snap.body.categories[0].id, name, price, needsPrep });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  t.product[name] = { id, price };
  return id;
}

export const item = (t: Tenant, name: string, qty = 1, note?: string) => ({ id: uuid(), productId: t.product[name].id, qty, ...(note ? { note } : {}) });

export async function newOrder(api: Api, t: Tenant, token: string, items: ReturnType<typeof item>[] = [], extra: Record<string, unknown> = {}) {
  const id = uuid();
  const r = await api.post("/orders", token, { id, type: "dine_in", tableId: t.tableId, items, ...extra });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body as any; // eslint-disable-line @typescript-eslint/no-explicit-any
}
