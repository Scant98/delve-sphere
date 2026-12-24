// Demo businesses (SPEC §8). Idempotent: existing businesses are left untouched unless `reset` is set.
// Used by `npm run seed` and, when DEMO_SEED=1, at server boot (hosted previews whose disk starts empty).
import { byCode, registry } from "./platform.ts";
import { addStaff, createBusiness } from "./provision.ts";

const DEMO = [
  { code: "DEMO", name: "Mgahawa wa Demo", vertical: "restaurant" as const, tin: "123-456-789",
    team: [["manager", "Meneja", "manager", "222222"], ["cashier", "Keshia", "cashier", "333333"], ["waiter1", "Juma", "waiter", "444444"],
      ["waiter2", "Neema", "waiter", "555555"], ["kitchen", "Jiko", "kitchen", "666666"]] as const },
  { code: "DUKA", name: "Duka la Demo", vertical: "retail" as const, tin: "987-654-321", team: [] as const },
];

export const DEMO_LOGINS = "DEMO owner/111111 manager/222222 cashier/333333 waiter1/444444 waiter2/555555 kitchen/666666 · DUKA owner/111111";

export async function seedDemo({ reset = false, log = console.log }: { reset?: boolean; log?: (m: string) => void } = {}) {
  for (const d of DEMO) {
    const existing = byCode(d.code);
    if (existing && reset) {
      if (existing.mode !== "demo") throw new Error("Will not reset a live customer");
      registry().prepare("DELETE FROM customers WHERE id=?").run(existing.id); // archive old file
    } else if (existing) { log(`${d.code}: already exists (use --reset to recreate)`); continue; }
    const { business } = await createBusiness({
      code: d.code, name: d.name, vertical: d.vertical, vatRatePercent: 18, tin: d.tin, sampleData: true,
      owner: { name: "Mmiliki", username: "owner", pin: "111111" },
    }, Date.now(), { mode: "demo", expiresAt: null });
    for (const [username, name, role, pin] of d.team) await addStaff(business.id, { username, name, role, pin });
    log(`${d.code}: created (${d.vertical})`);
  }
}
