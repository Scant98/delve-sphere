import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { get, run, tx } from "./db.ts";
import { createSession, hashPin, pinSchema } from "./auth.ts";
import { SAMPLE } from "./verticals.ts";
import { toBusiness } from "./views.ts";
import { text } from "./http.ts";

export const provisionBody = z.object({
  name: text(100), vertical: z.enum(["restaurant", "retail"]),
  owner: z.object({
    name: text(60), username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, "username: 3-32 chars a-z 0-9 . _ -"), pin: pinSchema,
  }),
  sampleData: z.boolean().optional(),
});
export type ProvisionInput = z.infer<typeof provisionBody> & { code?: string; vatRatePercent?: number; tin?: string };

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // no 0 O 1 I
const newCode = () => Array.from(randomBytes(6), (b) => ALPHABET[b % ALPHABET.length]).join("");

export function addSampleData(businessId: string, vertical: "restaurant" | "retail") {
  const s = SAMPLE[vertical];
  s.categories.forEach((c, i) => {
    const cid = randomUUID();
    run("INSERT INTO categories (id, businessId, name, sort) VALUES (?,?,?,?)", cid, businessId, c.name, i);
    for (const p of c.products) {
      run("INSERT INTO products (id, businessId, categoryId, name, price, available, needsPrep) VALUES (?,?,?,?,?,1,?)",
        randomUUID(), businessId, cid, p.name, p.price, p.needsPrep === false ? 0 : 1);
    }
  });
  for (const t of s.tables) run("INSERT INTO dining_tables (id, businessId, name, seats, zone) VALUES (?,?,?,?,?)", randomUUID(), businessId, t.name, t.seats, t.zone ?? null);
}

/** Used by POST /businesses, `npm run provision` and the seed script. Returns the owner's first session token. */
export async function createBusiness(inp: ProvisionInput, now = Date.now()) {
  const pinHash = await hashPin(inp.owner.pin);
  return tx(() => {
    const bid = randomUUID(), sid = randomUUID();
    let code = inp.code;
    if (code) { if (get("SELECT 1 FROM businesses WHERE code = ?", code)) throw new Error(`business code ${code} already exists`); }
    else do { code = newCode(); } while (get("SELECT 1 FROM businesses WHERE code = ?", code));
    run("INSERT INTO businesses (id, code, name, vertical, vatRatePercent, tin, createdAt) VALUES (?,?,?,?,?,?,?)",
      bid, code!, inp.name, inp.vertical, inp.vatRatePercent ?? 18, inp.tin ?? null, now);
    run("INSERT INTO staff (id, businessId, name, username, role, pinHash, createdAt) VALUES (?,?,?,?, 'owner', ?, ?)", sid, bid, inp.owner.name, inp.owner.username, pinHash, now);
    if (inp.sampleData) addSampleData(bid, inp.vertical);
    return { business: toBusiness(get("SELECT * FROM businesses WHERE id = ?", bid)!), ownerId: sid, token: createSession(sid, bid, now) };
  });
}

/** Add a staff member to an existing business (CLI / seed). */
export async function addStaff(businessId: string, s: { name: string; username: string; role: "owner" | "manager" | "cashier" | "waiter" | "kitchen"; pin: string }) {
  const pinHash = await hashPin(s.pin);
  const sid = randomUUID();
  run("INSERT INTO staff (id, businessId, name, username, role, pinHash, createdAt) VALUES (?,?,?,?,?,?,?)", sid, businessId, s.name, s.username, s.role, pinHash, Date.now());
  return sid;
}
