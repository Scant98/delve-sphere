// Runs once per server process at boot: opens/migrates the DB and starts the webhook worker, so queued deliveries
// survive a restart even before the first request arrives.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") (await import("./server/webhooks")).startBackground();
}
