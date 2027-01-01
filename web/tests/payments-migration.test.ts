import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { migrate } from "../src/server/db.ts";
import { MIGRATIONS } from "../src/server/schema.ts";
import { readMethods } from "../src/server/views.ts";

test("v10 keeps every payment as it was, in order, and then takes a method of the business's own", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = OFF");
  for (const sql of MIGRATIONS.slice(0, 9)) db.exec(sql);
  db.exec("PRAGMA user_version = 9; PRAGMA foreign_keys = ON");
  db.exec(`INSERT INTO businesses(id,code,name,vertical,createdAt,paymentMethods) VALUES('b','B','B','retail',1,'["cash","mpesa"]')`);
  db.exec("INSERT INTO staff(id,businessId,name,username,role,pinHash,createdAt) VALUES('s','b','S','s','owner','x',1)");
  db.exec("INSERT INTO orders(id,businessId,number,type,staffId,status,createdAt,updatedAt) VALUES('o','b',1,'counter','s','open',1,1)");
  const add = (id: string, method: string, at: number) => db.prepare("INSERT INTO payments(id,orderId,businessId,method,amount,reference,staffId,createdAt) VALUES(?,'o','b',?,500,?,'s',?)").run(id, method, id === "z" ? null : `R${id}`, at);
  add("z", "cash", 7); add("a", "mpesa", 7); add("m", "card", 7);                 // same moment: only the row order tells which came first
  assert.throws(() => add("n", "crdb", 8), /CHECK/);
  const rows = () => db.prepare("SELECT id,orderId,businessId,method,amount,reference,staffId,createdAt FROM payments ORDER BY createdAt, rowid").all();
  const before = rows();
  migrate(db);
  assert.equal(db.prepare("PRAGMA user_version").get()!.user_version, MIGRATIONS.length);
  assert.deepEqual(rows(), before);
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='payments' AND sql IS NOT NULL ORDER BY name").all().map((r) => r.name), ["payments_business", "payments_order", "payments_uncounted"]);
  add("n", "crdb", 8); assert.equal(rows().length, 4);
  assert.throws(() => db.exec("UPDATE payments SET amount = 0"), /CHECK/);
  db.exec("DELETE FROM orders"); assert.equal(rows().length, 0);                  // still tied to its order
  // the setting saved by the older version is read as before
  assert.deepEqual(readMethods(db.prepare("SELECT paymentMethods p FROM businesses").get()!.p).filter((m) => m.on).map((m) => m.id), ["cash", "mpesa"]);
  for (const raw of [null, "", "[]", "not json", '["gone"]']) assert.equal(readMethods(raw).filter((m) => m.on).length, 6, String(raw));
});
