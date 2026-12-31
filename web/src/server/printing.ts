// Printing for devices that cannot reach the Bluetooth printers themselves, such as an iPad (SPEC §9): they ask here, and the Android device
// beside the printers takes the request. Requests live in the change events only, so they reach that device at once and disappear with them.
import { z } from "zod";
import type { PrintAsk, PrintKind } from "../lib/types.ts";
import type { Auth } from "./auth.ts";
import { all, emit, get, run, tx } from "./db.ts";
import { conflict, id, notFound } from "./http.ts";
import { loadOrder } from "./orders.ts";

/** Nobody took it for this long: the customer has left, so it is not printed any more. */
const ASK_MS = 10 * 60_000;
const kind = z.enum(["order", "receipt"]);
export const askBody = z.object({ id, kind });
export const takeBody = z.object({ device: id });
export const stationBody = z.object({ device: id, kinds: z.array(kind).max(2) });

/** Device -> what it prints for the others. */
const stations = () => JSON.parse(get<{ value: string }>("SELECT value FROM meta WHERE key = 'printStations'")?.value ?? "{}") as Record<string, PrintKind[]>;
const together = (s: Record<string, PrintKind[]>) => kind.options.filter((k) => Object.values(s).some((l) => l.includes(k)));
export const printsFor = (): PrintKind[] => together(stations());

/** An Android device says what it prints for the others; nothing: it no longer does. */
export const setStation = (a: Auth, b: z.infer<typeof stationBody>) => tx(() => {
  const before = stations(), after = { ...before, [b.device]: b.kinds }, kinds = together(after);
  if (!b.kinds.length) delete after[b.device];
  if (JSON.stringify(after) !== JSON.stringify(before)) run("INSERT INTO meta (key, value) VALUES ('printStations', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(after));
  if (kinds.join() !== together(before).join()) emit(a.biz.id, "printer", a.biz.id, { kinds });
  return { kinds };
});

const find = (businessId: string, askId: string): PrintAsk | undefined => {
  const rows = all<{ data: string }>("SELECT data FROM events WHERE businessId = ? AND entity = 'print' AND entityId = ? ORDER BY seq", businessId, askId);
  return rows.length ? JSON.parse(rows[rows.length - 1].data) as PrintAsk : undefined;
};

/** Asking again with the same id changes nothing and tells how far it is. */
export const ask = (a: Auth, orderId: string, b: z.infer<typeof askBody>, now = Date.now()): PrintAsk => tx(() => {
  const known = find(a.biz.id, b.id);
  if (known) { if (known.orderId !== orderId || known.kind !== b.kind) throw conflict("id_conflict", "Id already in use"); return known; }
  const order = loadOrder(a.biz.id, orderId);
  if (!order) throw notFound("Order");
  if (b.kind === "receipt" && order.status !== "paid") throw conflict("not_paid", "The order is not paid yet");
  if (!printsFor().includes(b.kind)) throw conflict("no_printer", "No Android device prints this for the business");
  const x: PrintAsk = { id: b.id, orderId, kind: b.kind, staffId: a.staff.id, at: now };
  emit(a.biz.id, "print", x.id, x, "asked", now);
  return x;
});

/** One device gets it, once: two devices beside the printers never print the same request. The same device may ask again after a lost answer. */
export const take = (a: Auth, askId: string, device: string, now = Date.now()) => tx(() => {
  const x = find(a.biz.id, askId);
  if (!x) throw notFound("Print request");
  if (x.device && x.device !== device) throw conflict("taken", "Another device prints this");
  if (!x.device && now - x.at > ASK_MS) throw conflict("too_late", "This was asked too long ago");
  const order = loadOrder(a.biz.id, x.orderId);
  if (!order) throw notFound("Order");
  if (!x.device) emit(a.biz.id, "print", x.id, { ...x, device }, "taken", now);
  return { ...x, device, order };
});

/** The device has it in its own queue, which survives a restart. Only now the one who asked hears that it worked. */
export const queued = (a: Auth, askId: string, device: string, now = Date.now()) => tx(() => {
  const x = find(a.biz.id, askId);
  if (!x || x.device !== device) throw notFound("Print request");
  if (!x.queued) emit(a.biz.id, "print", x.id, { ...x, queued: true }, "queued", now);
  return { ...x, queued: true };
});
