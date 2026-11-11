import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { all, get, run } from "./db.ts";
import { notFound, unprocessable } from "./http.ts";
import { assertPublicHost, parseWebhookUrl } from "./ssrf.ts";
import type { BizRow } from "./auth.ts";

export const webhookBody = z.object({
  url: z.string().trim().min(1).max(2000),
  events: z.array(z.string().regex(/^(\*|[a-z]+\.(upserted|deleted)(:[a-z_]+)?)$/, "invalid event pattern")).min(1).max(20).default(["*"]),
});

const view = (r: Record<string, unknown>) => ({ id: r.id as string, url: r.url as string, events: JSON.parse(r.events as string) as string[], active: r.active === 1, createdAt: r.createdAt as number });

export const listWebhooks = (biz: BizRow) => all("SELECT * FROM webhooks WHERE businessId = ? ORDER BY createdAt", biz.id).map(view);

export async function createWebhook(biz: BizRow, b: z.infer<typeof webhookBody>) {
  try { await assertPublicHost(parseWebhookUrl(b.url)); } catch (e) { throw unprocessable((e as Error).message); }
  if (listWebhooks(biz).length >= 20) throw unprocessable("Too many webhooks (max 20)");
  const id = randomUUID(), secret = randomBytes(32).toString("hex"), now = Date.now();
  run("INSERT INTO webhooks (id, businessId, url, events, secret, createdAt) VALUES (?,?,?,?,?,?)", id, biz.id, b.url, JSON.stringify(b.events), secret, now);
  return { id, url: b.url, events: b.events, active: true, secret };   // the only time the secret is ever returned
}

export function deleteWebhook(biz: BizRow, id: string) {
  if (!get("SELECT 1 FROM webhooks WHERE id = ? AND businessId = ?", id, biz.id)) throw notFound("Webhook");
  run("DELETE FROM webhooks WHERE id = ?", id);
}

export function deliveries(biz: BizRow, id: string) {
  if (!get("SELECT 1 FROM webhooks WHERE id = ? AND businessId = ?", id, biz.id)) throw notFound("Webhook");
  return all("SELECT id, eventSeq, type, action, status, attempts, lastStatus, lastError, nextAttemptAt, createdAt, deliveredAt FROM webhook_deliveries WHERE webhookId = ? ORDER BY id DESC LIMIT 50", id)
    .map((r) => ({ ...r, action: r.action ?? undefined, lastStatus: r.lastStatus ?? undefined, lastError: r.lastError ?? undefined, deliveredAt: r.deliveredAt ?? undefined }));
}
