// Create a business from the command line:
//   npm run provision -- --name "Mama Lishe" --vertical restaurant --owner-name Asha --username asha --pin 123456 [--sample]
import { parseArgs } from "node:util";
import { createBusiness, provisionBody } from "../src/server/provision.ts";

const { values: v } = parseArgs({ options: {
  name: { type: "string" }, vertical: { type: "string", default: "restaurant" }, "owner-name": { type: "string" },
  username: { type: "string", default: "owner" }, pin: { type: "string" }, sample: { type: "boolean", default: false },
} });
const pin = v.pin ?? process.env.OWNER_PIN;
const parsed = provisionBody.safeParse({ name: v.name, vertical: v.vertical, sampleData: v.sample,
  owner: { name: v["owner-name"] ?? v.username, username: v.username, pin } });
if (!parsed.success) {
  console.error(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"));
  console.error('\nusage: npm run provision -- --name "Business" --vertical restaurant|retail --owner-name "Name" --username u --pin 123456 [--sample]\n(--pin may also come from OWNER_PIN)');
  process.exit(1);
}
const { business } = await createBusiness(parsed.data);
console.log(`Created ${business.name} (${business.vertical}). Business code: ${business.code}   owner login: ${parsed.data.owner.username}`);
