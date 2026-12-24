// Runs once per server process at boot: opens/migrates the DB and starts the webhook worker, so queued deliveries
// survive a restart even before the first request arrives.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.SITE_ONLY === "1") return;
  (await import("./server/platform")).registry();
  // Hosted previews (e.g. Vercel) start on an empty, temporary disk: load the demo businesses so there is something to log in to.
  if (process.env.DEMO_SEED === "1") await (await import("./server/demo")).seedDemo();
  (await import("./server/webhooks")).startBackground();
  (await import("./server/store/email")).startEmail();
}
