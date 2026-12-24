import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { get, getDb, run, tx } from "./db.ts";
import { createSession, hashPin, pinSchema } from "./auth.ts";
import { audit, byCode, byId, inCustomer, register, registry, type Customer } from "./platform.ts";
import { SAMPLE } from "./verticals.ts";
import { toBusiness } from "./views.ts";
import { text } from "./http.ts";
import type { Role } from "../lib/types.ts";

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
export async function createBusiness(inp: ProvisionInput, now = Date.now(), options?: {
  mode: Customer["mode"]; expiresAt: number | null; activation?: { digest: string; expiresAt: number }
}) {
  const hash = await hashPin(inp.owner.pin);
  const bid = randomUUID();
  let code = inp.code;
  if (!code) do { code = newCode(); } while (byCode(code));
  const c: Customer = { id: bid, code, generation: bid, createdAt: now, mode: options?.mode ?? "live", suspended: 0, expiresAt: options?.expiresAt ?? null };
  // Publish routing metadata only after the complete customer transaction commits.
  const db = registry();
  db.exec("BEGIN IMMEDIATE");
  try {
    register(c);
    const result = inCustomer(c, () => {
      getDb(true);
      return insertBusiness(inp, now, hash, bid, c.code, options?.activation);
    });
    audit(bid, "created");
    if (options?.activation) audit(bid, "handoff issued");
    db.exec("COMMIT");
    return result;
  } catch (e) { db.exec("ROLLBACK"); throw e; }
}

export function insertBusiness(inp: ProvisionInput, now: number, pinHash: string, bid: string, code: string, activation?: { digest: string; expiresAt: number }) {
  return tx(() => {
    const sid = randomUUID();
    run("INSERT INTO businesses (id, code, name, vertical, vatRatePercent, tin, createdAt) VALUES (?,?,?,?,?,?,?)",
      bid, code!, inp.name, inp.vertical, inp.vatRatePercent ?? 18, inp.tin ?? null, now);
    run("INSERT INTO staff (id, businessId, name, username, role, pinHash, createdAt) VALUES (?,?,?,?, 'owner', ?, ?)", sid, bid, inp.owner.name, inp.owner.username, pinHash, now);
    if (inp.sampleData) addSampleData(bid, inp.vertical);
    if (activation) run("INSERT INTO activation VALUES(?,?,?)", sid, activation.digest, activation.expiresAt);
    return { business: toBusiness(get("SELECT * FROM businesses WHERE id = ?", bid)!), ownerId: sid, token: activation ? undefined : createSession(sid, bid, now) };
  });
}

/** Add a staff member to an existing business (CLI / seed). */
export async function addStaff(businessId: string, s: { name: string; username: string; role: Role; pin: string }) {
  const pinHash = await hashPin(s.pin);
  const sid = randomUUID();
  const c = byId(businessId);
  if (!c) throw new Error("Unknown customer");
  inCustomer(c, () => run("INSERT INTO staff (id, businessId, name, username, role, pinHash, createdAt) VALUES (?,?,?,?,?,?,?)", sid, businessId, s.name, s.username, s.role, pinHash, Date.now()));
  return sid;
}
