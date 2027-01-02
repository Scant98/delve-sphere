// Runs once per server process at boot: opens/migrates the DB and starts the webhook worker, so queued deliveries
// survive a restart even before the first request arrives.
import { previewing, siteOnly } from "./lib/site";

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || siteOnly()) return;
  if (previewing()) process.env.DATA_DIR ||= "/tmp/delve";   // the only place that can be written to there
  (await import("./server/platform")).registry();
  // Hosted previews (e.g. Vercel) start on an empty, temporary disk: load the demo businesses so there is something to log in to.
  if (process.env.DEMO_SEED === "1" || previewing()) { const demo = await import("./server/demo"); await demo.seedDemo(); demo.seedSales(); }
  (await import("./server/webhooks")).startBackground();
  (await import("./server/store/email")).startEmail();
}
