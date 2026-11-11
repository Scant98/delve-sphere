// Demo data (SPEC §8). Dev only; idempotent: existing businesses are left untouched. `--reset` recreates them.
import { get, run, tx } from "../src/server/db.ts";
import { addStaff, createBusiness } from "../src/server/provision.ts";

if (process.env.NODE_ENV === "production" && !process.argv.includes("--force")) {
  console.error("Refusing to seed demo data with NODE_ENV=production (pass --force if you really mean it).");
  process.exit(1);
}

const DEMO = [
  { code: "DEMO", name: "Mgahawa wa Demo", vertical: "restaurant" as const, tin: "123-456-789",
    team: [["manager", "Meneja", "manager", "222222"], ["cashier", "Keshia", "cashier", "333333"], ["waiter1", "Juma", "waiter", "444444"],
      ["waiter2", "Neema", "waiter", "555555"], ["kitchen", "Jiko", "kitchen", "666666"]] as const },
  { code: "DUKA", name: "Duka la Demo", vertical: "retail" as const, tin: "987-654-321", team: [] as const },
];

for (const d of DEMO) {
  const existing = get<{ id: string }>("SELECT id FROM businesses WHERE code = ?", d.code);
  if (existing && process.argv.includes("--reset")) {
    tx(() => { run("DELETE FROM events WHERE businessId = ?", existing.id); run("DELETE FROM businesses WHERE id = ?", existing.id); });
  } else if (existing) { console.log(`${d.code}: already exists (use --reset to recreate)`); continue; }
  const { business } = await createBusiness({
    code: d.code, name: d.name, vertical: d.vertical, vatRatePercent: 18, tin: d.tin, sampleData: true,
    owner: { name: "Mmiliki", username: "owner", pin: "111111" },
  });
  for (const [username, name, role, pin] of d.team) await addStaff(business.id, { username, name, role, pin });
  console.log(`${d.code}: created (${d.vertical})`);
}
console.log("Logins: DEMO owner/111111 manager/222222 cashier/333333 waiter1/444444 waiter2/555555 kitchen/666666 · DUKA owner/111111");
