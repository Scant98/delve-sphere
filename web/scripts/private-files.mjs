// Supplier costs are private and never committed. Without the file, the store simply starts with no costs filled in.
import { existsSync, writeFileSync } from "node:fs";
const file = new URL("../src/server/store/supplier-costs.json", import.meta.url);
if (!existsSync(file)) { writeFileSync(file, "{}\n"); console.log("No supplier-costs.json here: the store starts without supplier costs."); }
