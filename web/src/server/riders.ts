// What a rider's own phone may do. A rider has no login: a private link stands for them, and it opens only their own orders and their own place.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { NextRequest } from "next/server";
import type { Rider, RiderPlace } from "../lib/types.ts";
import { sha256, type BizRow } from "./auth.ts";
import { all, get, run } from "./db.ts";
import { ApiError, checkOrigin, notFound, paused } from "./http.ts";
import { loadOrders, place, setDelivery, setupOf } from "./orders.ts";
import { blocked, byCode, inCustomer } from "./platform.ts";

/** A place older than this says nothing any more. It is not shown, and it is erased. */
const FORGET = 2 * 3600_000;

export function newLink(biz: BizRow, riderId: string, now = Date.now()) {
  if (!setupOf(biz).riders.some((r) => r.id === riderId)) throw notFound("Rider");
  const secret = randomBytes(32).toString("base64url");
  run("INSERT INTO rider_links (riderId, businessId, digest, createdAt) VALUES (?,?,?,?) ON CONFLICT(riderId) DO UPDATE SET digest = excluded.digest, createdAt = excluded.createdAt", riderId, biz.id, sha256(secret), now);
  run("DELETE FROM rider_places WHERE riderId = ?", riderId);
  // After the #, so it is never sent to a server by itself, and never lands in a log.
  return { path: `/rider#${String(biz.code)}.${secret}` };
}

export function places(biz: BizRow, now = Date.now()) {
  run("DELETE FROM rider_places WHERE at < ?", now - FORGET);
  const here = new Set(setupOf(biz).riders.map((r) => r.id));
  const riders = all<{ riderId: string; lat: number; lng: number; accuracy: number | null; at: number }>("SELECT * FROM rider_places WHERE businessId = ?", biz.id)
    .filter((r) => here.has(r.riderId)).map((r): RiderPlace => ({ id: r.riderId, lat: r.lat, lng: r.lng, accuracy: r.accuracy ?? undefined, at: r.at }));
  // A browser key is public by nature: it is limited to DELVE's own address in Google's console, not by hiding it.
  return { mapsKey: process.env.GOOGLE_MAPS_KEY || undefined, now, riders };
}

export interface RiderCtx { biz: BizRow; rider: Rider }
/** Runs `fn` for the rider this link belongs to. Whatever is wrong with a link, the answer is the same. */
export function asRider<X>(req: NextRequest, fn: (c: RiderCtx) => X): X {
  if (req.method !== "GET") checkOrigin(req);
  const no = () => new ApiError(401, "unauthorized", "This link does not work any more. Ask the restaurant for a new one.");
  const [code, secret] = (req.headers.get("x-delve-rider") ?? "").split(".");
  const customer = code && secret && code.length <= 20 && secret.length <= 100 ? byCode(code) : undefined;
  if (!customer) throw no();
  return inCustomer(customer, () => {
    const link = get<{ riderId: string }>("SELECT riderId FROM rider_links WHERE digest = ? AND businessId = ?", sha256(secret), customer.id);
    const biz = link && get<BizRow>("SELECT * FROM businesses WHERE id = ?", customer.id), rider = biz && setupOf(biz).riders.find((r) => r.id === link.riderId);
    if (!biz || !rider) throw no();
    if (blocked()) throw paused();
    return fn({ biz, rider });
  });
}

/** Only what is needed at the door: no other orders, no staff, no takings. */
export function myRound({ biz, rider }: RiderCtx) {
  const at = get<{ at: number }>("SELECT at FROM rider_places WHERE riderId = ?", rider.id)?.at;
  const orders = loadOrders("o.businessId = ? AND o.status <> 'void' AND json_extract(o.delivery, '$.riderId') = ? AND json_extract(o.delivery, '$.outAt') IS NOT NULL AND json_extract(o.delivery, '$.doneAt') IS NULL ORDER BY o.number", biz.id, rider.id);
  return {
    business: { name: biz.name, phone: (biz.phone as string | null) ?? undefined }, rider: { name: rider.name }, sharedAt: at,
    orders: orders.map((o) => ({
      id: o.id, number: o.number, customerName: o.customerName, note: o.note, ...o.delivery!, riderId: undefined, riderName: undefined,
      items: o.items.filter((i) => !i.voided && i.productId !== biz.id).map((i) => ({ name: i.name, qty: i.qty })), collect: o.status === "paid" ? 0 : Math.max(0, o.total - o.paid),
    })),
  };
}
export const placeBody = place.extend({ accuracy: z.number().min(0).max(1e6).optional() });
export function setPlace({ biz, rider }: RiderCtx, b: z.infer<typeof placeBody>, now = Date.now()) {
  run("INSERT INTO rider_places (riderId, businessId, lat, lng, accuracy, at) VALUES (?,?,?,?,?,?) ON CONFLICT(riderId) DO UPDATE SET lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy, at = excluded.at",
    rider.id, biz.id, b.lat, b.lng, b.accuracy === undefined ? null : Math.round(b.accuracy), now);
  return { at: now };
}
export const forgetPlace = ({ rider }: RiderCtx) => { run("DELETE FROM rider_places WHERE riderId = ?", rider.id); return { ok: true }; };
export function arrived(c: RiderCtx, orderId: string) {
  if (!myRound(c).orders.some((o) => o.id === orderId)) throw notFound("Order");
  setDelivery(c.biz, orderId, { step: "done" });
  return myRound(c);
}
