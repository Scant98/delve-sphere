// Demo data (SPEC §8). Dev only; idempotent: existing businesses are left untouched. `--reset` recreates them.
import { DEMO_LOGINS, seedDemo } from "../src/server/demo.ts";

if (process.env.NODE_ENV === "production" && !process.argv.includes("--force")) {
  console.error("Refusing to seed demo data with NODE_ENV=production (pass --force if you really mean it).");
  process.exit(1);
}

await seedDemo({ reset: process.argv.includes("--reset") });
console.log(`Logins: ${DEMO_LOGINS}`);
