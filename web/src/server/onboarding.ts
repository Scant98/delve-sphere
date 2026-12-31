import { randomBytes } from "node:crypto";
import { z } from "zod";
import { hashPin, pinSchema, revokeSessions, sha256 } from "./auth.ts";
import { get, run, tx } from "./db.ts";
import { forbidden, notFound, paused, text, unprocessable } from "./http.ts";
import { audit, blocked, byCode, failureKey, inCustomer, registry } from "./platform.ts";
import { createBusiness, provisionBody } from "./provision.ts";
import { DAY } from "./time.ts";

export const onboardingBody = provisionBody.extend({
  owner: provisionBody.shape.owner.extend({ pin: pinSchema.optional() }),
  mode: z.enum(["demo", "live"]).default("live"),
  expiresAt: z.number().int().positive().max(4102444800000).nullable().optional(),
});
function issue(req: Request) {
  const origin = process.env.PUBLIC_SERVER_URL || req.headers.get("origin") || req.url;
  const u = URL.parse(origin);
  if (!u || u.username || u.password || !(u.protocol === "https:" || (u.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname))))
    throw unprocessable("Configure PUBLIC_SERVER_URL with the public HTTPS origin");
  const credential = randomBytes(24).toString("base64url");
  return { serverUrl: u.origin, appUrl: u.origin + "/activate", credential, expiresAt: Date.now() + DAY };
}
export async function onboard(req: Request, b: z.infer<typeof onboardingBody>) {
  // Compatibility with legacy company integrations that supply the initial PIN.
  const handoff = b.owner.pin ? undefined : issue(req);
  const { business } = await createBusiness({ ...b, owner: { ...b.owner, pin: b.owner.pin ?? randomBytes(32).toString("hex") } },
    Date.now(), { mode: b.mode, expiresAt: b.expiresAt ?? null,
      activation: handoff && { digest: sha256(handoff.credential), expiresAt: handoff.expiresAt } });
  return { business, handoff: handoff && { ...handoff, businessCode: business.code, username: b.owner.username } };
}
export function reissue(req: Request, businessId: string) {
  const h = issue(req);
  const owner = get<{ id: string; username: string; code: string }>(`SELECT s.id,s.username,b.code FROM activation a
    JOIN staff s ON s.id=a.staffId JOIN businesses b ON b.id=s.businessId
    WHERE s.businessId=? AND s.role='owner' AND s.active=1`, businessId);
  if (!owner) throw notFound("Pending activation");
  run("UPDATE activation SET digest=?,expiresAt=? WHERE staffId=?", sha256(h.credential), h.expiresAt, owner.id);
  audit(businessId, "handoff issued");
  return { ...h, businessCode: owner.code, username: owner.username };
}
export const activateBody = z.strictObject({
  businessCode: text(20), username: text(32), credential: text(64), pin: pinSchema,
});
export const checkBody = activateBody.omit({ pin: true });
/** Says whose key this is, without using it up. The same refusal as `activate`, whatever is wrong. */
export function checkActivation(b: z.infer<typeof checkBody>) {
  const c = byCode(b.businessCode);
  const invalid = () => forbidden("Invalid or expired activation details");
  if (!c) throw invalid();
  return inCustomer(c, () => {
    const r = get<{ owner: string; name: string; vertical: "restaurant" | "retail"; expiresAt: number }>(`SELECT s.name AS owner, b.name, b.vertical, a.expiresAt FROM activation a
      JOIN staff s ON a.staffId=s.id JOIN businesses b ON b.id=s.businessId
      WHERE s.businessId=? AND s.username=? AND s.active=1 AND s.role='owner' AND a.digest=? AND a.expiresAt>?`, c.id, b.username.toLowerCase(), sha256(b.credential), Date.now());
    if (!r) throw invalid();
    if (blocked()) throw paused();
    return r;
  });
}
export async function activate(b: z.infer<typeof activateBody>) {
  const c = byCode(b.businessCode);
  const invalid = () => forbidden("Invalid or expired activation details");
  if (!c) throw invalid();
  return inCustomer(c, async () => {
    const digest = sha256(b.credential);
    const pending = () => get<{ id: string }>(`SELECT s.id FROM activation a JOIN staff s ON a.staffId=s.id WHERE
      s.businessId=? AND s.username=? AND s.active=1 AND s.role='owner' AND a.digest=? AND a.expiresAt>?`,
      c.id, b.username.toLowerCase(), digest, Date.now());
    if (!pending()) throw invalid();
    if (blocked()) throw paused();   // only after a good key: never reveals which codes exist
    const hash = await hashPin(b.pin);
    tx(() => {
      const owner = pending();
      if (!owner) throw invalid();
      if (blocked()) throw paused();
      run("DELETE FROM activation WHERE staffId=?", owner.id);
      run("UPDATE staff SET pinHash=? WHERE id=? AND businessId=?", hash, owner.id, c.id);
      revokeSessions(owner.id);
    });
    registry().prepare("DELETE FROM login_failures WHERE key=?").run(failureKey("u:" + c.code + "|" + b.username.toLowerCase()));
    audit(c.id, "activated");
    return { ok: true };
  });
}
