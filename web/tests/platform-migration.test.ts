import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { MIGRATIONS } from "../src/server/schema.ts";
import { hashPin, sha256 } from "../src/server/auth.ts";

test("split and customer restore preserve business records without copying other customers or restoring revoked sessions", async () => {
  const root = mkdtempSync(join(tmpdir(), "delve-migration-"));
  const source = join(root,"legacy.db"), dir = join(root,"split");
  const env = { ...process.env, DATA_DIR: dir, BACKUP_DIR: root };
  const tool = (script: string, ...args: string[]) => execFileSync(process.execPath, [script, ...args], { env, encoding: "utf8", stdio: "pipe" }).trim();
  const a = randomUUID(), b = randomUUID();
  try {
    const legacy = new DatabaseSync(source);
    legacy.exec("PRAGMA foreign_keys=OFF");
    for (const sql of MIGRATIONS.slice(0,6)) legacy.exec(sql);
    legacy.exec("PRAGMA user_version=6; PRAGMA foreign_keys=ON");
    const hash = await hashPin("123456");
    for (const [id, code] of [[a,"ALPHA"],[b,"BRAVO"]]) {
      legacy.prepare("INSERT INTO businesses(id,code,name,vertical,createdAt,suspended) VALUES(?,?,?,'retail',1,?)").run(id,code,code,Number(id===b));
      legacy.prepare("INSERT INTO staff(id,businessId,name,username,role,pinHash,createdAt) VALUES(?,?,?,'owner','owner',?,1)").run(id,id,code,hash);
      legacy.prepare("INSERT INTO sessions VALUES(?,?,?,?,?,0)").run(sha256(code),id,id,Date.now(),Date.now()+1000000);
      legacy.prepare("INSERT INTO employees(id,businessId,name,salary,startedOn,staffId) VALUES(?,?,?,500000,'2026-01-01',?)").run(id,id,code,id);
      legacy.prepare("INSERT INTO entries(id,businessId,date,ref,memo,source,createdAt) VALUES(?,?,'2026-01-31','1','Pay','payroll',1)").run(id,id);
      legacy.prepare("INSERT INTO payroll_runs VALUES(?,?,'2026-01','1000',?,1)").run(id,id,id);
      legacy.prepare("INSERT INTO payslips VALUES(?,'2026-01',?,?,500000,0,0,0,500000,0,500000,0,0,500000,0,0,0)").run(id,id,id);
      legacy.prepare("INSERT INTO assets(id,businessId,name,code,cost,residual,boughtOn,months) VALUES(?,?,?,'1000',5000,0,'2026-01-01',12)").run(id,id,code);
      legacy.prepare("INSERT INTO depreciations VALUES(?,'2026-01',200,?)").run(id,id);
      legacy.prepare("INSERT INTO events(businessId,type,entity,entityId,at) VALUES(?,'staff.upserted','staff',?,?)").run(id,id,Date.now());
    }
    legacy.close();
    const before = readFileSync(source);
    tool("scripts/databases.ts","split",source,dir);
    assert.deepEqual(readFileSync(source),before);
    assert.throws(() => tool("scripts/databases.ts","split",source,dir));
    const registry = new DatabaseSync(join(dir,"platform.db"), {readOnly:true});
    assert.throws(() => registry.prepare("SELECT * FROM employees"));
    assert.equal(registry.prepare("SELECT suspended FROM customers WHERE id=?").get(b)?.suspended,1);
    assert.equal(registry.prepare("SELECT customerId FROM session_routes WHERE tokenHash=?").get(sha256("ALPHA"))?.customerId,a);
    const file = (id: string) => join(dir,"customers",id+".db");
    for (const id of [a,b]) {
      const db = new DatabaseSync(file(id), {readOnly:true});
      assert.deepEqual(db.prepare("SELECT id FROM businesses").all().map(r=>r.id),[id]);
      assert.equal(db.prepare("SELECT pinHash FROM staff").get()?.pinHash,hash);
      assert.deepEqual(db.prepare("SELECT employeeId FROM payslips").all().map(r=>r.employeeId),[id]);
      assert.deepEqual(db.prepare("SELECT assetId FROM depreciations").all().map(r=>r.assetId),[id]);
      assert.equal(db.prepare("SELECT seq FROM sqlite_sequence WHERE name='events'").get()?.seq,2);
      assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
      db.close();
    }
    // a dish photograph lives in the customer's own file, so a backup carries it and a restore brings it back
    const photo = new DatabaseSync(file(a)), dish = randomUUID();
    photo.prepare("INSERT INTO categories(id,businessId,name) VALUES(?,?,'Food')").run(dish,a);
    photo.prepare("INSERT INTO products(id,businessId,categoryId,name,price,picture) VALUES(?,?,?,'Pilau',6000,'v1')").run(dish,a,dish);
    photo.prepare("INSERT INTO product_pictures(productId,businessId,data,small,createdAt) VALUES(?,?,?,?,1)").run(dish,a,Buffer.from("full"),Buffer.from("small"));
    photo.close();
    const set = tool("../deploy/vps/backup.mjs","ALPHA");
    assert.deepEqual(readdirSync(join(set,"customers")).filter(s=>s.endsWith(".db")),[a+".db"]);
    const snap = join(set,"customers",a+".db");
    assert.throws(() => tool("scripts/databases.ts","restore","BRAVO",snap));
    const live = new DatabaseSync(file(a));
    live.exec("UPDATE businesses SET name='Renamed'");
    live.exec("DELETE FROM product_pictures; UPDATE products SET picture=NULL");
    live.close();
    tool("scripts/databases.ts","restore","ALPHA",snap);
    const generation = String(registry.prepare("SELECT generation FROM customers WHERE id=?").get(a)?.generation);
    assert.notEqual(generation,a);
    assert.equal(registry.prepare("SELECT generation FROM customers WHERE id=?").get(b)?.generation,b);
    assert.equal(registry.prepare("SELECT COUNT(*) n FROM session_routes").get()?.n,1);
    const restored = new DatabaseSync(file(generation), {readOnly:true});
    assert.equal(restored.prepare("SELECT name FROM businesses").get()?.name,"ALPHA");
    assert.equal(restored.prepare("SELECT COUNT(*) n FROM sessions").get()?.n,0);
    assert.equal(restored.prepare("SELECT picture FROM products").get()?.picture,"v1");
    assert.equal(Buffer.from(restored.prepare("SELECT data FROM product_pictures").get()?.data as Uint8Array).toString(),"full");
    restored.close();
    registry.close();
  } finally { rmSync(root, {recursive:true,force:true}); }
});
